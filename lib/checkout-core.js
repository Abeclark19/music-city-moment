/* ============================================================================
   Checkout logic — shared by every host this site can run on.
   ============================================================================
   There are two ways to serve the checkout:

     api/checkout.js    a Vercel function, deployed with the site
     worker/src/index.js a Cloudflare Worker, deployed separately

   Both are thin wrappers around this file. The logic lives here exactly once,
   for the same reason data/catalog.json holds the prices exactly once: two
   copies of the rules for what a cart may contain would drift apart, and the
   drift would show up as a customer being allowed to buy something the other
   half of the system would have refused.

   ---------------------------------------------------------------------------
   THE RULE THIS FILE ENFORCES

   The browser sends only { id, qty }. It never sends a price, and this code
   never reads one from the request even if one is present. Every amount is
   looked up here, from the catalog, on the server.

   This is not paranoia about hackers. Anyone can open dev tools, edit a price
   to 1, and press buy. If the server trusted that number it would charge one
   cent, and the order would look completely normal in Stripe. A price that
   arrives from the browser is a price a buyer can edit.

   ---------------------------------------------------------------------------
   WHY THE CATALOG IS IMPORTED RATHER THAN COPIED

   ../data/catalog.json is the same file the website reads. A second price list
   here would be two files that must be edited together forever, and the day
   they drift is the day a customer is shown one price and charged another.

   The consequence: changing a price means redeploying whichever checkout you
   use. On Vercel that happens automatically with the site. On Cloudflare it is
   a separate `npm run deploy`.
   ========================================================================= */

import catalog from "../data/catalog.json";

export { catalog };

const STRIPE = "https://api.stripe.com/v1/checkout/sessions";
const MAX_LINES = 50;

/* --- helpers -------------------------------------------------------------- */

const byId = new Map((catalog.products || []).map((p) => [p.id, p]));

function cors(origin, allowed) {
  // Echo the origin only when it is on the allowlist. Returning "*" would let
  // any site on the internet drive this endpoint from a visitor's browser.
  const ok = allowed.includes(origin);
  return {
    "access-control-allow-origin": ok ? origin : allowed[0] || "null",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

// Stripe's API is form-encoded, including nested fields, so objects are
// flattened into bracket notation rather than sent as JSON.
function attemptId(body) {
  const a = body && body.attempt;
  if (typeof a === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(a)) return a;
  return crypto.randomUUID();
}

function form(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item && typeof item === "object") form(item, `${key}[${i}]`, out);
        else out.append(`${key}[${i}]`, String(item));
      });
    } else if (typeof v === "object") {
      form(v, key, out);
    } else {
      out.append(key, String(v));
    }
  }
  return out;
}

/* --- shipping ---------------------------------------------------------------
   Returns either { options } for Stripe, { pickup: true }, or { error }.
   An unconfigured shipping mode is an error on purpose: shipping a parcel and
   charging nothing for it is a loss taken silently on every order, and the
   alternative -- defaulting to some number I invented -- is worse.
   -------------------------------------------------------------------------- */

function shippingFor(subtotal, currency) {
  const s = catalog.shipping || {};
  if (s.mode === null || s.mode === undefined) {
    return {
      error:
        "Shipping is not configured. Set shipping.mode in data/catalog.json to " +
        '"pickup", "flat" or "free_over", then redeploy this Worker.',
    };
  }
  if (s.mode === "pickup") return { pickup: true };

  if (s.mode === "flat" || s.mode === "free_over") {
    if (typeof s.flat_cents !== "number" || !Number.isInteger(s.flat_cents) || s.flat_cents < 0) {
      return { error: 'shipping.flat_cents must be a whole number of cents when mode is "' + s.mode + '".' };
    }
    let amount = s.flat_cents;
    let label = "Standard shipping";
    if (s.mode === "free_over") {
      if (typeof s.free_over_cents !== "number" || !Number.isInteger(s.free_over_cents)) {
        return { error: 'shipping.free_over_cents must be a whole number of cents when mode is "free_over".' };
      }
      if (subtotal >= s.free_over_cents) { amount = 0; label = "Free shipping"; }
    }
    return {
      options: [{
        shipping_rate_data: {
          type: "fixed_amount",
          display_name: label,
          fixed_amount: { amount, currency },
        },
      }],
    };
  }
  return { error: 'shipping.mode must be "pickup", "flat" or "free_over", not "' + String(s.mode) + '".' };
}

/* --- cart validation ----------------------------------------------------------
   Every reason to reject is reported, not just the first, so a broken cart is
   fixed in one round trip instead of several.
   ----------------------------------------------------------------------------- */

function validate(items) {
  const errors = [];
  if (!Array.isArray(items) || items.length === 0) {
    return { errors: ["The cart is empty."] };
  }
  if (items.length > MAX_LINES) {
    return { errors: [`A cart cannot have more than ${MAX_LINES} different items.`] };
  }

  const lines = [];
  const counted = new Map();

  for (const raw of items) {
    if (!raw || typeof raw !== "object") { errors.push("A cart line is not an object."); continue; }
    const id = raw.id;
    if (typeof id !== "string" || !id) { errors.push("A cart line has no id."); continue; }

    const p = byId.get(id);
    if (!p) { errors.push(`There is no product with the id "${id}".`); continue; }

    // Duplicate lines are summed rather than rejected: two tabs adding the
    // same item is a normal thing for a customer to do.
    const qty = raw.qty;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) {
      errors.push(`"${id}" has a quantity that is not a whole number of at least 1.`);
      continue;
    }
    counted.set(id, (counted.get(id) || 0) + qty);
  }

  for (const [id, qty] of counted) {
    const p = byId.get(id);

    if (typeof p.price_cents !== "number" || !Number.isInteger(p.price_cents) || p.price_cents <= 0) {
      errors.push(`"${id}" has no usable price in data/catalog.json, so it cannot be sold.`);
      continue;
    }
    const max = Number.isInteger(p.max_per_order) && p.max_per_order > 0 ? p.max_per_order : 10;
    if (qty > max) {
      errors.push(`"${id}" is limited to ${max} per order; the cart asked for ${qty}.`);
      continue;
    }
    if (p.stock !== null && p.stock !== undefined) {
      if (!Number.isInteger(p.stock) || p.stock < 0) {
        errors.push(`"${id}" has a stock value that is not a whole number.`);
        continue;
      }
      if (p.stock === 0) { errors.push(`"${p.name}" is sold out.`); continue; }
      if (qty > p.stock) {
        errors.push(`Only ${p.stock} of "${p.name}" ${p.stock === 1 ? "is" : "are"} left; the cart asked for ${qty}.`);
        continue;
      }
    }
    lines.push({ product: p, qty });
  }

  if (!lines.length && !errors.length) errors.push("The cart is empty.");
  return { errors, lines };
}

/* --- the two things a host can ask for ------------------------------------- */

export function health() {
  // Deliberately says nothing about whether the Stripe key is valid. A health
  // check that reports on a secret is a health check that leaks.
  return {
    status: 200,
    body: {
      ok: true,
      products: byId.size,
      shipping_configured: (catalog.shipping || {}).mode !== null &&
                           (catalog.shipping || {}).mode !== undefined,
    },
  };
}

export async function createCheckout({ body, env }) {
  /* --- the request is judged before the server's own configuration is -------
     Order matters here, and it was the wrong way round until a live deploy
     with no key set returned 503 to a deliberately tampered request. A bad
     request is a bad request whether or not we could have fulfilled a good
     one: answering "not configured" to an attempt at price tampering tells
     the sender nothing true, and during setup it reports the wrong problem.
     Validation is pure and cheap, so there is nothing to save by skipping it.
     ---------------------------------------------------------------------- */

  // Any price-shaped field is refused, loudly. Silently dropping it would
  // leave whoever sent it believing it had been honoured.
  for (const k of ["price", "price_cents", "amount", "total", "total_cents", "subtotal"]) {
    if (body && Object.prototype.hasOwnProperty.call(body, k)) {
      return { status: 400, body: { error:
        `Prices are never accepted from the browser. Remove "${k}" from the request; ` +
        "the server prices every line itself." } };
    }
  }

  const { errors, lines } = validate(body && body.items);
  if (errors.length) return { status: 400, body: { error: errors[0], errors } };

  // Now the things that are our fault rather than the caller's.
  if (!env.STRIPE_SECRET_KEY) {
    return { status: 503, body: { error: "Checkout is not connected yet. The STRIPE_SECRET_KEY secret has not been set." } };
  }

  const currency = String(catalog.currency || "USD").toLowerCase();
  const subtotal = lines.reduce((n, l) => n + l.product.price_cents * l.qty, 0);

  const ship = shippingFor(subtotal, currency);
  if (ship.error) return { status: 503, body: { error: ship.error } };

  const site = String(env.SITE_URL || "").replace(/\/+$/, "");
  if (!site) {
    return { status: 503, body: { error: "SITE_URL is not set, so Stripe has nowhere to return the customer." } };
  }

  const payload = {
    mode: "payment",
    success_url: `${site}/thanks.html?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/cart.html`,
    // What was bought, as ids, so the cockpit's record of the sale says so.
    // Stripe caps a metadata value at 500 characters.
    metadata: { items: lines.map((l) => `${l.product.id}:${l.qty}`).join(",").slice(0, 500) },
    line_items: lines.map((l) => ({
      quantity: l.qty,
      price_data: {
        currency,
        unit_amount: l.product.price_cents,
        product_data: { name: l.product.name },
      },
    })),
  };
  if (!ship.pickup) {
    payload.shipping_address_collection = { allowed_countries: ["US"] };
    payload.shipping_options = ship.options;
  }

  const res = await fetch(STRIPE, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
      // Stops a double-click becoming two payment pages. Keyed on the
      // browser's per-page `attempt` as well as the cart: keyed on the cart
      // alone, two customers buying the same thing within Stripe's 24-hour
      // idempotency window were handed the SAME checkout session. Without a
      // usable attempt id the key is random — no double-click protection,
      // but never someone else's session.
      "idempotency-key": `mcm-${attemptId(body)}-${lines.map((l) => l.product.id + "x" + l.qty).join("_")}`.slice(0, 255),
    },
    body: form(payload).toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    // Stripe's own message can carry account detail, so it goes to the log and
    // the customer gets a plain failure.
    console.error("stripe error", res.status, JSON.stringify(data).slice(0, 500));
    return { status: 502, body: { error: "The payment page could not be created. Nothing has been charged." } };
  }

  return { status: 200, body: { url: data.url, subtotal_cents: subtotal } };
}

/* --- one request in, one response out -------------------------------------
   Routing is by the last path segment so the same function answers /checkout
   on a Worker and /api/checkout on Vercel without either wrapper caring.
   ------------------------------------------------------------------------ */

export async function handle(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get("origin") || "";
  const head = cors(origin, allowed);
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  const leaf = path.split("/").pop();

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: head });

  if (leaf === "health") {
    const r = health();
    return json(r.body, r.status, head);
  }
  if (leaf !== "checkout") return json({ error: "Not found" }, 404, head);
  if (request.method !== "POST") return json({ error: "Use POST" }, 405, head);

  // A same-origin request sends no Origin header at all; that is normal and
  // must not be refused. Only a stated, unrecognised origin is rejected.
  if (allowed.length && origin && !allowed.includes(origin)) {
    return json({ error: "This origin is not allowed to create a checkout." }, 403, head);
  }

  let body;
  try { body = await request.json(); }
  catch { return json({ error: "The request body was not valid JSON." }, 400, head); }

  const r = await createCheckout({ body, env });
  return json(r.body, r.status, head);
}
