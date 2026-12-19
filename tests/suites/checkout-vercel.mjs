/* Drives the Vercel edge functions directly, Stripe stubbed. */
process.env.STRIPE_SECRET_KEY = "sk_test_FAKE_NOT_REAL";
process.env.SITE_URL = "https://music-city-moment.vercel.app";
process.env.ALLOWED_ORIGINS = "https://music-city-moment.vercel.app";

let pass = 0, fail = 0; const fails = [];
const ok = (n, c, d) => c ? pass++ : (fail++, fails.push(n + (d ? "  ->  " + d : "")));
const eq = (n, g, w) => ok(n, g === w, `got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`);

let captured = null, capturedKey = null;
const real = globalThis.fetch;
globalThis.fetch = async (u, init) => {
  if (String(u).startsWith("https://api.stripe.com")) {
    captured = new URLSearchParams(init.body);
    capturedKey = init.headers["idempotency-key"];
    return new Response(JSON.stringify({ url: "https://checkout.stripe.com/FAKE" }), { status: 200 });
  }
  return real(u, init);
};

const checkout = (await import(process.env.V_CHECKOUT)).default;
const healthFn = (await import(process.env.V_HEALTH)).default;

async function post(body, headers = {}) {
  captured = null;
  const res = await checkout(new Request("https://music-city-moment.vercel.app/api/checkout", {
    method: "POST", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }));
  let data = null; try { data = await res.clone().json(); } catch {}
  return { status: res.status, data, headers: res.headers };
}

const ITEM = { items: [{ id: "placeholder-magnet-set", qty: 2 }] };

console.log("=== same-origin: no Origin header at all ===");
{
  // This is the case the Worker version would have refused. A browser making a
  // same-origin request sends no Origin, and rejecting that would break the
  // entire reason for putting checkout next to the pages.
  const r = await post(ITEM);
  eq("no Origin header is allowed", r.status, 200);
  eq("priced from the catalog, not the request", captured.get("line_items[0][price_data][unit_amount]"), "2400");
  ok("returns to the site it came from",
     captured.get("success_url").startsWith("https://music-city-moment.vercel.app/thanks.html"),
     captured.get("success_url"));
  ok("cancel returns to the cart",
     captured.get("cancel_url") === "https://music-city-moment.vercel.app/cart.html", captured.get("cancel_url"));
}

console.log("=== cross-origin is still policed ===");
{
  const good = await post(ITEM, { origin: "https://music-city-moment.vercel.app" });
  eq("the allowed origin works", good.status, 200);
  eq("and is echoed back", good.headers.get("access-control-allow-origin"), "https://music-city-moment.vercel.app");

  const bad = await post(ITEM, { origin: "https://evil.example" });
  eq("an unrecognised origin is refused", bad.status, 403);
  ok("nothing sent to Stripe for it", captured === null);
  ok("its origin is not echoed",
     bad.headers.get("access-control-allow-origin") !== "https://evil.example");
}

console.log("=== the money rule holds on this host too ===");
{
  for (const f of ["price", "price_cents", "amount", "total", "total_cents", "subtotal"]) {
    const r = await post({ ...ITEM, [f]: 1 });
    eq(`refuses "${f}"`, r.status, 400);
    ok(`names "${f}"`, (r.data?.error || "").includes(f), r.data?.error);
    ok(`no Stripe call for "${f}"`, captured === null);
  }
  const tampered = await post({ items: [{ id: "placeholder-magnet-set", qty: 1, unit_amount: 1 }] });
  eq("a tampered line price is ignored", tampered.status, 200);
  eq("catalog price charged regardless", captured.get("line_items[0][price_data][unit_amount]"), "2400");
}

console.log("=== validation is the same code, so it behaves the same ===");
{
  eq("unknown id", (await post({ items: [{ id: "nope", qty: 1 }] })).status, 400);
  eq("fractional qty", (await post({ items: [{ id: "placeholder-magnet-set", qty: 1.5 }] })).status, 400);
  eq("over per-order limit", (await post({ items: [{ id: "placeholder-portrait-print", qty: 9 }] })).status, 400);
  eq("empty cart", (await post({ items: [] })).status, 400);
}

console.log("=== env comes from process.env on Vercel ===");
{
  const saved = process.env.SITE_URL;
  process.env.SITE_URL = "";
  const r = await post(ITEM);
  eq("missing SITE_URL is reported, not guessed", r.status, 503);
  ok("names the variable", /SITE_URL/.test(r.data?.error || ""), r.data?.error);
  process.env.SITE_URL = saved;

  // Same ordering guarantee on this host.
  const savedKey0 = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = "";
  const tampered0 = await post({ ...ITEM, total: 1 });
  eq("no key + tampered total: 400, not 503", tampered0.status, 400);
  ok("names the field", /total/.test(tampered0.data?.error || ""), tampered0.data?.error);
  process.env.STRIPE_SECRET_KEY = savedKey0;

  const savedKey = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = "";
  const r2 = await post(ITEM);
  eq("missing key is reported", r2.status, 503);
  ok("names the secret", /STRIPE_SECRET_KEY/.test(r2.data?.error || ""));
  process.env.STRIPE_SECRET_KEY = savedKey;
}

console.log("=== one payment page per attempt, never a shared one ===");
{
  const key = async (body) => { await post(body); return capturedKey; };
  const a1 = await key({ ...ITEM, attempt: "aaaaaaaa1111" });
  const a2 = await key({ ...ITEM, attempt: "aaaaaaaa1111" });
  const b1 = await key({ ...ITEM, attempt: "bbbbbbbb2222" });
  eq("a double-click (same attempt) reuses the key", a2, a1);
  ok("a different customer with the same cart gets a different key", b1 !== a1, `${a1} vs ${b1}`);
  const n1 = await key(ITEM), n2 = await key(ITEM);
  ok("without an attempt id, keys never collide", n1 !== n2);
  const junk = await key({ ...ITEM, attempt: "<script>" });
  ok("a malformed attempt id is not trusted", !String(junk).includes("<script>"));
  await post(ITEM);
  eq("what was bought rides along to Stripe", captured.get("metadata[items]"), "placeholder-magnet-set:2");
}

console.log("=== /api/health ===");
{
  const res = await healthFn(new Request("https://music-city-moment.vercel.app/api/health"));
  const d = await res.json();
  eq("health 200", res.status, 200);
  eq("reports product count", d.products, 3);
  ok("leaks no key material", !JSON.stringify(d).includes("sk_test"));
  eq("not cached", res.headers.get("cache-control"), "no-store");
}

console.log("\n" + "=".repeat(62));
console.log(`PASS ${pass}   FAIL ${fail}`);
if (fails.length) { console.log("\nFailures:"); fails.forEach(f => console.log("  x " + f)); }
console.log("=".repeat(62));
process.exit(fail ? 1 : 0);
