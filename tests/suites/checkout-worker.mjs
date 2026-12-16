/* Drives the checkout Worker's own handler with Stripe stubbed out.
   Nothing here touches the network or a real key. */

const B = process.env.WTEST;
let pass = 0, fail = 0; const fails = [];
const ok = (n, c, d) => c ? pass++ : (fail++, fails.push(n + (d ? "  ->  " + d : "")));
const eq = (n, g, w) => ok(n, g === w, `got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`);

const ENV = {
  STRIPE_SECRET_KEY: "sk_test_FAKE_NOT_A_REAL_KEY",
  SITE_URL: "https://abeclark19.github.io/music-city-moment",
  ALLOWED_ORIGINS: "https://abeclark19.github.io",
};
const ORIGIN = "https://abeclark19.github.io";

let lastStripe = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith("https://api.stripe.com")) {
    lastStripe = { url: String(url), init, body: new URLSearchParams(init.body) };
    return new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/pay/FAKE" }),
      { status: 200, headers: { "content-type": "application/json" } });
  }
  return realFetch(url, init);
};

async function call(mod, body, { env = ENV, origin = ORIGIN, method = "POST", path = "/checkout" } = {}) {
  lastStripe = null;
  const req = new Request("https://w.example" + path, {
    method,
    headers: { "content-type": "application/json", origin },
    body: method === "POST" && body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  const res = await mod.default.fetch(req, env);
  let data = null;
  try { data = await res.clone().json(); } catch { /* no body */ }
  return { status: res.status, data, headers: res.headers, stripe: lastStripe };
}

const load = (name) => import(`${B}/${name}/bundle.mjs`);

/* ------------------------------------------------------------------ */
console.log("=== prices from the browser are refused, not ignored ===");
{
  const m = await load("flat");
  for (const field of ["price", "price_cents", "amount", "total", "total_cents", "subtotal"]) {
    const r = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }], [field]: 1 });
    eq(`rejects "${field}" in the body`, r.status, 400);
    ok(`names "${field}" in the message`, /never accepted from the browser/.test(r.data?.error || "") &&
       (r.data?.error || "").includes(field), r.data?.error);
    eq(`no Stripe call made for "${field}"`, r.stripe, null);
  }
}

console.log("=== the server prices every line itself ===");
{
  const m = await load("flat");
  // A line that *claims* a different price per item, as a tampered client would.
  const r = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 2, unit_amount: 1 }] });
  eq("a tampered unit_amount on a line does not break the call", r.status, 200);
  const b = r.stripe.body;
  eq("unit_amount comes from the catalog (2400), not the request",
     b.get("line_items[0][price_data][unit_amount]"), "2400");
  eq("quantity honoured", b.get("line_items[0][quantity]"), "2");
  eq("subtotal computed server-side", r.data.subtotal_cents, 4800);
  eq("currency from the catalog", b.get("line_items[0][price_data][currency]"), "usd");
  eq("mode is a one-off payment", b.get("mode"), "payment");
  ok("success_url returns to this site",
     b.get("success_url").startsWith("https://abeclark19.github.io/music-city-moment/thanks.html"),
     b.get("success_url"));
  ok("an idempotency key is sent, so a double click is one charge",
     !!r.stripe.init.headers["idempotency-key"]);
  ok("the key is sent as a bearer token, not in the URL",
     r.stripe.init.headers.authorization === "Bearer " + ENV.STRIPE_SECRET_KEY &&
     !r.stripe.url.includes("sk_test"));
}

console.log("=== bad carts ===");
{
  const m = await load("flat");
  const cases = [
    ["empty array", { items: [] }, /cart is empty/i],
    ["missing items", {}, /cart is empty/i],
    ["items not an array", { items: "nope" }, /cart is empty/i],
    ["unknown id", { items: [{ id: "nope", qty: 1 }] }, /no product with the id "nope"/],
    ["no id", { items: [{ qty: 1 }] }, /has no id/],
    ["qty zero", { items: [{ id: "placeholder-magnet-set", qty: 0 }] }, /whole number of at least 1/],
    ["qty negative", { items: [{ id: "placeholder-magnet-set", qty: -3 }] }, /whole number of at least 1/],
    ["qty fractional", { items: [{ id: "placeholder-magnet-set", qty: 1.5 }] }, /whole number of at least 1/],
    ["qty as a string", { items: [{ id: "placeholder-magnet-set", qty: "2" }] }, /whole number of at least 1/],
    ["over max_per_order", { items: [{ id: "placeholder-portrait-print", qty: 4 }] }, /limited to 3 per order/],
    ["over stock", { items: [{ id: "placeholder-portrait-print", qty: 3 }, { id: "placeholder-portrait-print", qty: 3 }] }, /limited to 3 per order/],
  ];
  for (const [name, body, re] of cases) {
    const r = await call(m, body);
    eq(`${name}: 400`, r.status, 400);
    ok(`${name}: explains why`, re.test(r.data?.error || ""), r.data?.error);
    eq(`${name}: nothing sent to Stripe`, r.stripe, null);
  }

  const many = { items: Array.from({ length: 51 }, (_, i) => ({ id: "placeholder-magnet-set", qty: 1 })) };
  const r = await call(m, many);
  eq("51 lines: refused", r.status, 400);
  ok("51 lines: says the limit", /more than 50/.test(r.data?.error || ""), r.data?.error);

  const bad = await call(m, "{not json");
  eq("malformed JSON: 400", bad.status, 400);
  ok("malformed JSON: says so", /not valid JSON/.test(bad.data?.error || ""));

  // Two tabs adding the same thing is normal, not an attack.
  const dup = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 2 }, { id: "placeholder-magnet-set", qty: 3 }] });
  eq("duplicate lines are summed, not rejected", dup.status, 200);
  eq("summed quantity", dup.stripe.body.get("line_items[0][quantity]"), "5");
  eq("one line item, not two", dup.stripe.body.get("line_items[1][quantity]"), null);
}

console.log("=== sold out ===");
{
  const m = await load("pickup");   // this fixture has product 1 at stock 0
  const r = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }] });
  eq("sold out: refused", r.status, 400);
  ok("sold out: says which item", /sold out/i.test(r.data?.error || ""), r.data?.error);
  eq("sold out: nothing sent to Stripe", r.stripe, null);
}

console.log("=== shipping ===");
{
  const u = await load("unconfigured");
  const r = await call(u, { items: [{ id: "placeholder-magnet-set", qty: 1 }] });
  eq("unconfigured shipping: refuses rather than charging nothing for postage", r.status, 503);
  ok("unconfigured shipping: names the fix", /shipping\.mode/.test(r.data?.error || ""), r.data?.error);
  eq("unconfigured shipping: nothing sent to Stripe", r.stripe, null);

  const f = await load("flat");
  const rf = await call(f, { items: [{ id: "placeholder-magnet-set", qty: 1 }] });
  eq("flat: 200", rf.status, 200);
  eq("flat: rate is the configured 795", rf.stripe.body.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"), "795");
  ok("flat: a delivery address is collected", !!rf.stripe.body.get("shipping_address_collection[allowed_countries][0]"));

  const fo = await load("freeover");
  const under = await call(fo, { items: [{ id: "placeholder-magnet-set", qty: 1 }] });       // 2400
  eq("free_over under threshold: charged", under.stripe.body.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"), "795");
  const over = await call(fo, { items: [{ id: "placeholder-gift-card", qty: 1 }] });          // 10000 >= 7500
  eq("free_over at/over threshold: waived", over.stripe.body.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"), "0");
  eq("free_over: label says free", over.stripe.body.get("shipping_options[0][shipping_rate_data][display_name]"), "Free shipping");

  const p = await load("pickup");
  const rp = await call(p, { items: [{ id: "placeholder-portrait-print", qty: 1 }] });
  eq("pickup: 200", rp.status, 200);
  eq("pickup: no shipping options sent", rp.stripe.body.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"), null);
  eq("pickup: no address collected", rp.stripe.body.get("shipping_address_collection[allowed_countries][0]"), null);
}

console.log("=== misconfiguration is reported, not guessed at ===");
{
  const m = await load("flat");
  const noKey = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }] },
    { env: { ...ENV, STRIPE_SECRET_KEY: "" } });
  eq("no Stripe key: 503", noKey.status, 503);
  ok("no Stripe key: says which secret is missing", /STRIPE_SECRET_KEY/.test(noKey.data?.error || ""));

  // A bad request is reported as a bad request even when the server is not
  // configured -- the caller's problem is named before ours.
  const tamperedNoKey = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }], price_cents: 1 },
    { env: { ...ENV, STRIPE_SECRET_KEY: "" } });
  eq("no key + tampered price: reported as tampering, not misconfiguration", tamperedNoKey.status, 400);
  ok("no key + tampered price: names the field", /price_cents/.test(tamperedNoKey.data?.error || ""), tamperedNoKey.data?.error);
  const badIdNoKey = await call(m, { items: [{ id: "nope", qty: 1 }] },
    { env: { ...ENV, STRIPE_SECRET_KEY: "" } });
  eq("no key + unknown id: reported as a bad id", badIdNoKey.status, 400);
  ok("no key + unknown id: names the id", /"nope"/.test(badIdNoKey.data?.error || ""), badIdNoKey.data?.error);

  const noSite = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }] },
    { env: { ...ENV, SITE_URL: "" } });
  eq("no SITE_URL: 503", noSite.status, 503);
  ok("no SITE_URL: says so", /SITE_URL/.test(noSite.data?.error || ""));
}

console.log("=== origin, methods, health ===");
{
  const m = await load("flat");
  const bad = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }] },
    { origin: "https://evil.example" });
  eq("disallowed origin: 403", bad.status, 403);
  eq("disallowed origin: nothing sent to Stripe", bad.stripe, null);
  ok("disallowed origin: CORS header does not echo it",
     bad.headers.get("access-control-allow-origin") !== "https://evil.example",
     bad.headers.get("access-control-allow-origin"));
  ok("allowed origin is echoed, never '*'",
     (await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }] }))
       .headers.get("access-control-allow-origin") === ORIGIN);

  const pre = await call(m, undefined, { method: "OPTIONS" });
  eq("OPTIONS preflight: 204", pre.status, 204);

  const get = await call(m, undefined, { method: "GET" });
  eq("GET /checkout: 405", get.status, 405);

  const nf = await call(m, undefined, { method: "GET", path: "/nope" });
  eq("unknown path: 404", nf.status, 404);

  const h = await call(m, undefined, { method: "GET", path: "/health" });
  eq("health: 200", h.status, 200);
  eq("health: reports the product count", h.data.products, 3);
  eq("health: reports shipping configured", h.data.shipping_configured, true);
  ok("health: leaks no key material", !JSON.stringify(h.data).includes("sk_test"));

  const hu = await call(await load("unconfigured"), undefined, { method: "GET", path: "/health" });
  eq("health: reports shipping NOT configured", hu.data.shipping_configured, false);
}

console.log("=== Stripe failing is reported without leaking its message ===");
{
  const m = await load("flat");
  const saved = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({ error: { message: "No such account acct_SENSITIVE_DETAIL" } }),
    { status: 402, headers: { "content-type": "application/json" } });
  const r = await call(m, { items: [{ id: "placeholder-magnet-set", qty: 1 }] });
  globalThis.fetch = saved;
  eq("stripe error: 502", r.status, 502);
  ok("stripe error: customer told nothing was charged", /Nothing has been charged/.test(r.data?.error || ""));
  ok("stripe error: account detail is NOT passed to the customer",
     !/acct_SENSITIVE_DETAIL/.test(JSON.stringify(r.data)), JSON.stringify(r.data));
}

console.log("\n" + "=".repeat(62));
console.log(`PASS ${pass}   FAIL ${fail}`);
if (fails.length) { console.log("\nFailures:"); fails.forEach(f => console.log("  x " + f)); }
console.log("=".repeat(62));
process.exit(fail ? 1 : 0);
