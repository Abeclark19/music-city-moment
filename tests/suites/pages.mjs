import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";

const BASE = process.env.BASE;
let pass = 0, fail = 0; const fails = [];
const ok = (n, c, d) => c ? pass++ : (fail++, fails.push(n + (d ? "  ->  " + d : "")));
const eq = (n, g, w) => ok(n, g === w, `got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`);

// What a visitor can actually read: body text with script and style source
// removed. body.textContent includes both, which made a /* comment */ inside an
// inline script look like leaked content.
function visibleText(doc) {
  const clone = doc.body.cloneNode(true);
  clone.querySelectorAll("script, style, template").forEach(n => n.remove());
  return clone.textContent;
}

async function ready(win, test, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { if (test(win)) return true; } catch { /* loading */ }
    await new Promise(r => setTimeout(r, 25));
  }
  return false;
}

async function load(path, { cart = null, base = BASE } = {}) {
  const errors = [];
  const vc = new VirtualConsole()
    .on("jsdomError", e => errors.push(String(e?.message || e)))
    .on("error", (...a) => errors.push(a.join(" ")));
  const dom = await JSDOM.fromURL(base + "/" + path, {
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      if (cart) { try { win.localStorage.setItem("mcm:cart:v1", JSON.stringify(cart)); } catch {} }
    },
  });
  await ready(dom.window, w => !!w.SHOP);
  return { doc: dom.window.document, win: dom.window, errors };
}

/* The same site is served by two hosts with different capabilities, and from a
   catalog whose shipping mode is a setting. Expectations are derived from both
   rather than hardcoded, or the suite is permanently wrong about one host. */
const CATALOG = JSON.parse(fs.readFileSync(process.env.CATALOG, "utf8"));
const SHIPPING_SET = CATALOG.shipping && CATALOG.shipping.mode !== null &&
                     CATALOG.shipping.mode !== undefined;
let HAS_API = false;
try {
  const r = await fetch(BASE + "/api/health");
  HAS_API = r.ok;
} catch { HAS_API = false; }
console.log(`[host] ${BASE}`);
console.log(`[host] checkout function present: ${HAS_API};  shipping configured: ${SHIPPING_SET} (${CATALOG.shipping?.mode})`);

const PAGES = ["index.html", "packages.html", "gallery.html", "shop.html",
               "cart.html", "book.html", "about.html", "thanks.html",
               "product.html?id=placeholder-magnet-set"];

console.log("=== every page ===");
for (const p of PAGES) {
  const { doc, win, errors } = await load(p);
  ok(`${p}: no script errors`, errors.length === 0, errors.join(" | "));
  ok(`${p}: store ran to completion`, !!win.SHOP);
  eq(`${p}: zero data problems`, win.SHOP?.problems.length ?? -1, 0);
  ok(`${p}: problems panel hidden`, doc.getElementById("data-problems").hidden);
  ok(`${p}: placeholder banner shown`, doc.getElementById("placeholder-banner").hidden === false);
  ok(`${p}: banner names the business details still to fill in`,
     /business details in data\/site\.js/.test(doc.getElementById("placeholder-banner").textContent),
     doc.getElementById("placeholder-banner").textContent.slice(0, 90));
  ok(`${p}: banner no longer flags the endpoint, now that it is set`,
     !/checkout endpoint/.test(doc.getElementById("placeholder-banner").textContent));
  eq(`${p}: brand bound`, doc.querySelector(".brand").textContent, "Music City Moment");
  ok(`${p}: title substituted`, !/\{\{name\}\}/.test(doc.title), doc.title);
  ok(`${p}: no external scripts or styles`,
     [...doc.querySelectorAll("script[src],link[href]")].every(e =>
       !/^https?:/i.test(e.getAttribute("src") || e.getAttribute("href"))));
  ok(`${p}: NO card, cvv or password field anywhere`,
     [...doc.querySelectorAll("input")].every(i =>
       !/card|cvv|cvc|securitycode|password/i.test(
         (i.name||"")+(i.id||"")+(i.autocomplete||"")+(i.type||""))));
  ok(`${p}: skip link`, !!doc.querySelector("a.skip"));
  // One phrase of the tagline is marked *like this* so it can glow in the
  // hero. The same string is reused plainly in the footer and the meta
  // description, so the markers must never reach the screen.
  ok(`${p}: no neon markers leak into visible text`,
     !/\*[^*\n]{2,60}\*/.test(visibleText(doc)),
     (visibleText(doc).match(/\*[^*\n]{2,60}\*/g) || []).join(" | "));
  ok(`${p}: no markers in the meta description`,
     !/\*/.test(doc.querySelector('meta[name="description"]').content));
  ok(`${p}: marquee bulbs rendered`, !!doc.querySelector(".bulbs"));
  ok(`${p}: footer year`, /^\d{4}$/.test(doc.getElementById("year").textContent));
  ok(`${p}: booking CTA resolves`,
     [...doc.querySelectorAll("[data-book]")].every(a => a.getAttribute("href") === "book.html"));
  win.close();
}

console.log("=== the shop ===");
{
  const { doc, win } = await load("shop.html");
  eq("shop: three items", doc.querySelectorAll("#shop-grid .card").length, 3);
  eq("shop: count label", doc.getElementById("shop-count").textContent, "3 items");
  const prices = [...doc.querySelectorAll("#shop-grid .price")].map(e => e.textContent);
  eq("shop: prices formatted from cents", prices.join(" "), "$24.00 $48.00 $100.00");
  const t = doc.getElementById("shop-grid").textContent;
  ok("shop: no $0.00 anywhere", !/\$0\.00/.test(t), t.match(/\$[\d.,]+/g)?.join(" "));
  ok("shop: stock badge for a limited item", /In stock/.test(t));
  eq("shop: every item has an Add button", doc.querySelectorAll("#shop-grid [data-add]").length, 3);
  win.close();
}

console.log("=== product page ===");
{
  const { doc, win } = await load("product.html?id=placeholder-portrait-print");
  ok("product: name as heading", /Placeholder Portrait Print/.test(doc.querySelector("#product h1").textContent));
  ok("product: price from cents", /\$48\.00/.test(doc.getElementById("product").textContent));
  ok("product: per-order limit stated", /Limit 3 per order/.test(doc.getElementById("product").textContent));
  ok("product: placeholder image is inline SVG",
     doc.querySelector("#product img").getAttribute("src").startsWith("data:image/svg+xml"));
  win.close();
}
{
  const { doc, win } = await load("product.html?id=nope");
  ok("product(bad id): says not found", /Item not found/.test(doc.getElementById("product").textContent));
  ok("product(bad id): names the id", /nope/.test(doc.getElementById("product").textContent));
  win.close();
}
{
  const { doc, win } = await load("product.html");
  ok("product(no id): explains", /No item was named/.test(doc.getElementById("product").textContent));
  win.close();
}

console.log("=== packages ===");
{
  const { doc, win } = await load("packages.html");
  eq("packages: three sections", doc.querySelectorAll("#packages > section").length, 3);
  for (const id of ["placeholder-wedding", "placeholder-party", "placeholder-corporate"]) {
    ok(`packages: #${id} anchor`, !!doc.getElementById(id));
  }
  const t = doc.getElementById("packages").textContent;
  ok("packages: unpriced reads 'Quoted per event'", /Quoted per event/.test(t));
  ok("packages: NO $0.00", !/\$0\.00/.test(t));
  ok("packages: 'Not included' shown where present", /Not included/.test(t));
  ok("packages: date CTA carries the package id",
     /book\.html\?package=placeholder-wedding/.test(doc.getElementById("packages").innerHTML));
  win.close();
}

console.log("=== the cart ===");
{
  const { doc, win } = await load("cart.html");
  ok("cart(empty): says so", /Your cart is empty/.test(doc.getElementById("cart").textContent));
  ok("cart(empty): no pay button", !doc.getElementById("pay"));
  win.close();
}
{
  // 2 magnet sets (2400 each) + 1 print (4800) = 9600
  let payWentLiveEarly = false;
  const { doc, win } = await load("cart.html",
    { cart: { "placeholder-magnet-set": 2, "placeholder-portrait-print": 1 } });
  {
    // Poll the checkout area while it settles. If an enabled Pay button is
    // ever visible at the same time as an unresolved probe, that is the bug.
    const stop = Date.now() + 6000;
    const sampler = setInterval(() => {
      const h = doc.getElementById("checkout-host");
      if (!h) return;
      const btn = doc.getElementById("pay");
      if (btn && !btn.disabled && !HAS_API) payWentLiveEarly = true;
      if (Date.now() > stop) clearInterval(sampler);
    }, 20);
  }
  eq("cart: two lines", doc.querySelectorAll(".cart-lines > li").length, 2);
  const t = doc.getElementById("cart").textContent;
  ok("cart: subtotal is 96.00", /\$96\.00/.test(t), t.match(/\$[\d.,]+/g)?.join(" "));
  if (SHIPPING_SET) {
    ok("cart: configured shipping is named and priced, not left vague",
       /Collected at your event|Standard shipping|Free shipping/.test(t), t.slice(-220));
    ok("cart: total is exact once shipping is known (no trailing +)",
       !/96\.00\s*\+/.test(t), t.slice(-220));
  } else {
    ok("cart: unknown shipping is stated, not zeroed", /Worked out at checkout/.test(t));
    ok("cart: total is marked provisional with a +",
       /96\.00\+/.test(t.replace(/\s+/g, "")), t.slice(-220));
  }
  eq("cart: header count reflects 3 items", doc.querySelector(".cart-count").textContent, "3");

  /* The endpoint is relative, so it is a claim about THIS host. The cart must
     end up telling the truth about it either way: a live button where there is
     a server, and a disabled one with a reason where there is not. That is the
     actual invariant, so it is what gets asserted. */
  await ready(win, () => {
    const h = doc.getElementById("checkout-host");
    return h && !/Checking payment/.test(h.textContent) && h.textContent.trim() !== "";
  }, 10000);
  const host = doc.getElementById("checkout-host");
  ok("cart: the checkout area resolves out of its checking state",
     !/Checking payment/.test(host.textContent), host.textContent.slice(0, 80));
  // Sampled from the very first paint onwards: a live Pay button must never
  // appear while the host capability is still unknown.
  ok("cart: no live Pay button was shown before the probe resolved",
     !payWentLiveEarly, "a clickable Pay button appeared while checking");

  if (HAS_API) {
    ok("cart: a live Pay button where a checkout function answers", !!doc.getElementById("pay"),
       host.textContent.slice(0, 90));
    const payBtn = doc.getElementById("pay");
    ok("cart: and it is enabled", payBtn && !payBtn.disabled);
    ok("cart: not claiming the host cannot take payment", !/cannot take payment/.test(host.textContent));
  } else {
    const pay = host.querySelector("button");
    ok("cart: pay button disabled on a files-only host", pay && pay.disabled, String(pay && pay.disabled));
    ok("cart: explains that this copy cannot take payment",
       /cannot take payment/.test(host.textContent), host.textContent.slice(0, 120));
    ok("cart: says the live site can", /live site can take payment/.test(host.textContent));
    ok("cart: no live pay handler", !doc.getElementById("pay"));
    ok("cart: offers email as the fallback route to order", /mailto:/.test(host.innerHTML));
  }

  // Quantity controls actually change the cart.
  doc.querySelector('[data-inc="placeholder-magnet-set"]').click();
  await ready(win, () => doc.getElementById("cart").textContent.includes("$120.00"), 4000);
  ok("cart: + raises the subtotal to 120.00",
     /\$120\.00/.test(doc.getElementById("cart").textContent),
     doc.getElementById("cart").textContent.match(/\$[\d.,]+/g)?.join(" "));
  doc.querySelector('[data-del="placeholder-portrait-print"]').click();
  await ready(win, () => doc.querySelectorAll(".cart-lines > li").length === 1, 4000);
  eq("cart: remove drops the line", doc.querySelectorAll(".cart-lines > li").length, 1);
  win.close();
}
{
  // Stock is 6 and max_per_order is 3: the cart must clamp to 3 and say so.
  const { doc, win } = await load("cart.html", { cart: { "placeholder-portrait-print": 9 } });
  ok("cart: over-limit quantity is clamped", /reduced to 3/.test(doc.getElementById("cart").textContent),
     doc.getElementById("cart").textContent.slice(0, 160));
  ok("cart: clamped line priced at 3 x 48.00 = 144.00",
     /\$144\.00/.test(doc.getElementById("cart").textContent));
  win.close();
}
{
  // A line for a product that no longer exists must vanish, not render blank.
  const { doc, win } = await load("cart.html", { cart: { "deleted-product": 2, "placeholder-magnet-set": 1 } });
  eq("cart: deleted product dropped", doc.querySelectorAll(".cart-lines > li").length, 1);
  ok("cart: remaining line intact", /\$24\.00/.test(doc.getElementById("cart").textContent));
  win.close();
}
{
  const { doc, win } = await load("cart.html", { cart: { "placeholder-magnet-set": "lots" } });
  eq("cart: a nonsense quantity is ignored, not rendered as NaN",
     doc.querySelectorAll(".cart-lines > li").length, 0);
  ok("cart: no NaN on the page", !/NaN/.test(visibleText(doc)));
  win.close();
}

console.log("=== add to cart from the shop ===");
{
  const { doc, win } = await load("shop.html");
  doc.querySelector('[data-add="placeholder-magnet-set"]').click();
  await ready(win, () => doc.querySelector(".cart-count").textContent === "1", 4000);
  eq("add: header count becomes 1", doc.querySelector(".cart-count").textContent, "1");
  ok("add: toast shown", doc.getElementById("toast").hidden === false);
  // max_per_order is 3 on the print; a fourth press must not go through.
  for (let i = 0; i < 5; i++) doc.querySelector('[data-add="placeholder-portrait-print"]').click();
  await new Promise(r => setTimeout(r, 120));
  eq("add: respects max_per_order of 3", win.SHOP.readCart()["placeholder-portrait-print"], 3);
  win.close();
}

console.log("=== booking form ===");
{
  const { doc, win } = await load("book.html?package=placeholder-corporate");
  // window.SHOP existing does not mean book.js has run: it is published before
  // shop:ready fires, and over a network the two scripts can finish in either
  // order. Wait for the thing being asserted, not for a proxy for it.
  await ready(win, () => doc.getElementById("f_package").options.length > 0, 10000);
  eq("book: package preselected from the link", doc.getElementById("f_package").value, "placeholder-corporate");
  eq("book: package options = 'Not sure yet' + 3", doc.getElementById("f_package").options.length, 4);
  const today = new Date().toISOString().slice(0, 10);
  eq("book: past dates blocked from today", doc.getElementById("f_date").min, today);
  ok("book: honest about the mail handoff",
     /opens your own email app/.test(doc.getElementById("enquiry-note").textContent),
     doc.getElementById("enquiry-note").textContent);
  ok("book: every field has a label",
     [...doc.querySelectorAll("#enquiry input,#enquiry select,#enquiry textarea")]
       .every(i => !!doc.querySelector(`label[for="${i.id}"]`)));
  ok("book: form has no markup action", !doc.getElementById("enquiry").getAttribute("action"));
  win.close();
}

console.log("=== gallery placeholders ===");
{
  const { doc, win } = await load("gallery.html");
  const imgs = [...doc.querySelectorAll("img[data-ph]")];
  ok("gallery: placeholders present", imgs.length === 8);
  ok("gallery: every one filled with an inline SVG, none left empty",
     imgs.every(i => (i.getAttribute("src") || "").startsWith("data:image/svg+xml")),
     imgs.map(i => (i.getAttribute("src") || "").slice(0, 12)).join(","));
  ok("gallery: says plainly these are not photographs",
     /placeholders, not photographs/i.test(visibleText(doc)));
  win.close();
}

console.log("=== money() ===");
{
  const { win } = await load("index.html");
  const m = win.SHOP.money;
  eq("money: 2400 -> $24.00", m(2400), "$24.00");
  eq("money: 1650 -> $16.50", m(1650), "$16.50");
  eq("money: 2405 -> $24.05", m(2405), "$24.05");
  eq("money: 100000 -> $1,000.00", m(100000), "$1,000.00");
  eq("money: 0 -> $0.00 (priceText decides what that means)", m(0), "$0.00");
  eq("money: null -> null", m(null), null);
  eq("money: float rejected", m(24.5), null);
  eq("money: string rejected", m("2400"), null);
  win.close();
}

console.log("=== one price, two readers: page vs server ===");
{
  // The whole point of a single catalog file. If these ever disagree, a
  // customer is shown one number and charged another.
  const catalog = CATALOG;
  const { doc, win } = await load("shop.html");
  for (const p of catalog.products) {
    const card = [...doc.querySelectorAll("#shop-grid .card")]
      .find(c => c.textContent.includes(p.name));
    ok(`page shows the catalog price for ${p.id}`,
       card && card.querySelector(".price").textContent === win.SHOP.money(p.price_cents),
       card && card.querySelector(".price").textContent);
  }
  // And the Worker, from the same file, agrees line for line.
  const mod = await import(process.env.WORKER_BUNDLE);
  const items = catalog.products.map(p => ({ id: p.id, qty: 1 }));
  let stripeBody = null;
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    if (String(u).startsWith("https://api.stripe.com")) {
      stripeBody = new URLSearchParams(init.body);
      return new Response(JSON.stringify({ url: "https://checkout.stripe.com/FAKE" }), { status: 200 });
    }
    return real(u, init);
  };
  const res = await mod.default.fetch(
    new Request("https://w/checkout", { method: "POST", headers: { origin: "https://abeclark19.github.io" }, body: JSON.stringify({ items }) }),
    { STRIPE_SECRET_KEY: "sk_test_FAKE", SITE_URL: "https://x.example", ALLOWED_ORIGINS: "https://abeclark19.github.io" });
  globalThis.fetch = real;
  eq("worker accepts the full catalog as a cart", res.status, 200);
  catalog.products.forEach((p, i) => {
    eq(`worker charges the catalog price for ${p.id}`,
       stripeBody.get(`line_items[${i}][price_data][unit_amount]`), String(p.price_cents));
  });
  win.close();
}

console.log("=== broken catalog must be reported ===");
if (process.env.BROKEN_BASE) {
  const { doc, win } = await load("shop.html", { base: process.env.BROKEN_BASE });
  const panel = doc.getElementById("data-problems");
  ok("broken: panel shown", panel.hidden === false);
  const t = panel.textContent;
  ok("broken: dollars-as-cents flagged", /prints as \$0\.24/.test(t), t);
  ok("broken: names the correction", /write 2400/.test(t), t);
  ok("broken: duplicate id flagged", /share the id/.test(t), t);
  ok("broken: bad stock flagged", /stock value that is not a whole number/.test(t), t);
  ok("broken: bad shipping mode flagged", /not "pickup", "flat" or "free_over"/.test(t), t);
  ok("broken: the good item still renders", doc.querySelectorAll("#shop-grid .card").length >= 1,
     String(doc.querySelectorAll("#shop-grid .card").length));
  win.close();
}

console.log("=== the Broadway look ===");
{
  const { doc, win } = await load("index.html");
  const h1 = doc.querySelector("h1");
  const logo = doc.querySelector(".hero img.hero-logo");
  ok("hero: the logo is on the home page", !!logo);
  eq("hero: and names the business for screen readers", logo?.getAttribute("alt"), "Music City Moment");
  ok("hero: its size is reserved, so the page does not jump as it loads",
     logo?.getAttribute("width") === "1640" && logo?.getAttribute("height") === "600");
  const shots = [...doc.querySelectorAll(".moments-gallery img")];
  eq("photos: four on the home page", shots.length, 4);
  ok("photos: every one described for screen readers",
     shots.every(i => (i.getAttribute("alt") || "").length > 20), shots.map(i => i.getAttribute("alt")).join(" | "));
  ok("photos: every one has its size reserved and loads lazily",
     shots.every(i => +i.getAttribute("width") > 0 && +i.getAttribute("height") > 0 && i.getAttribute("loading") === "lazy"));
  ok("hero: the marked phrase glows", !!h1.querySelector("span.neon"), h1.innerHTML.slice(0, 100));
  eq("hero: and it is the phrase the data file marked",
     h1.querySelector("span.neon").textContent, "while your guests wait");
  ok("hero: the headline still reads as one sentence",
     /Photo magnets and portraits, made while your guests wait/.test(h1.textContent),
     h1.textContent);
  ok("hero: a marquee rule under the hero as well as the header",
     doc.querySelectorAll(".bulbs").length >= 2,
     String(doc.querySelectorAll(".bulbs").length));
  ok("hero: bulbs are decorative, so hidden from screen readers",
     [...doc.querySelectorAll(".bulbs")].every(b => b.getAttribute("aria-hidden") === "true"));
  ok("index: three numbered steps", doc.querySelectorAll(".steps > li").length === 3,
     String(doc.querySelectorAll(".steps > li").length));
  ok("index: closing call to action is the glowing slab", !!doc.querySelector(".spotlight"));
  ok("index: service area shown in the hero", !!doc.querySelector(".hero-actions [data-site='service_area']"));
  win.close();
}
for (const p of ["packages.html", "shop.html", "gallery.html", "thanks.html"]) {
  const { doc, win } = await load(p);
  ok(`${p}: has a spotlight block`, !!doc.querySelector(".spotlight"));
  ok(`${p}: spotlight is not empty`, doc.querySelector(".spotlight").textContent.trim().length > 20);
  win.close();
}
{
  // The self-hosted fonts must actually be reachable at the path the CSS
  // gives, or every page silently falls back to a system face and the whole
  // look quietly evaporates.
  for (const f of ["oswald-variable.woff2", "inter-variable.woff2"]) {
    const r = await fetch(BASE + "/assets/fonts/" + f);
    ok(`font ${f} is served`, r.status === 200, "status " + r.status);
    const buf = new Uint8Array(await r.arrayBuffer());
    const magic = String.fromCharCode(...buf.slice(0, 4));
    eq(`font ${f} is a real woff2, not an error page`, magic, "wOF2");
  }
}

console.log("=== launch basics, read from the raw HTML a crawler sees ===");
for (const p of ["index.html", "packages.html", "gallery.html", "shop.html", "cart.html",
                 "book.html", "about.html", "thanks.html", "product.html"]) {
  // Fetched raw, NOT through jsdom: link previews and search engines do not
  // run JavaScript, so this is exactly what they get.
  const raw = await (await fetch(BASE + "/" + p)).text();
  const title = (raw.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
  ok(`${p}: static <title> carries the real name, not {{name}}`,
     !/\{\{/.test(title) && /Music City Moment/.test(title), title);
  ok(`${p}: no inline <script> blocks (the CSP forbids them)`,
     !/<script>(?!<\/script>)/.test(raw) && !/<script(?![^>]*\bsrc=)[^>]*>\s*\S/.test(raw));
  ok(`${p}: favicon linked`, /rel="icon"[^>]*icon\.svg/.test(raw));
  ok(`${p}: apple touch icon linked`, /rel="apple-touch-icon"/.test(raw));
  const og = (raw.match(/property="og:image" content="([^"]*)"/) || [])[1] || "";
  ok(`${p}: og:image is an absolute https URL`, /^https:\/\//.test(og), og);
  ok(`${p}: og:title present and filled in`,
     /property="og:title" content="Music City Moment[^"]*"/.test(raw));
  ok(`${p}: large-image preview card`, /twitter:card" content="summary_large_image"/.test(raw));
}
for (const [path, magic, label] of [["assets/img/og.jpg", [0xff, 0xd8], "JPEG"],
                                    ["assets/img/apple-touch-icon.png", [0x89, 0x50], "PNG"],
                                    ["favicon.ico", [0x00, 0x00], "ICO"],
                                    ["assets/img/logo-820.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/logo-1640.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-cart-760.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-cart-1400.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-press-480.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-press-900.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-magnet-480.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-magnet-900.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-broadway-480.webp", [0x52, 0x49], "WebP"],
                                    ["assets/img/moment-broadway-900.webp", [0x52, 0x49], "WebP"]]) {
  const r = await fetch(BASE + "/" + path);
  const b = new Uint8Array(await r.arrayBuffer());
  ok(`${path} served`, r.status === 200, "status " + r.status);
  ok(`${path} is a real ${label}`, b[0] === magic[0] && b[1] === magic[1]);
}
{
  const { doc, win } = await load("index.html");
  await ready(win, () => doc.querySelectorAll("#package-cards .card").length > 0, 6000);
  // This section was empty on every page view from launch until it was looked
  // at in a screenshot: mountPackages returned before reaching these cards.
  eq("index: package cards are drawn on the home page",
     doc.querySelectorAll("#package-cards .card").length, 3);
  ok("index: package labels show a separator, not an escaped entity",
     [...doc.querySelectorAll("#package-cards .eyebrow")].every(e => !/&|middot/.test(e.textContent)),
     [...doc.querySelectorAll("#package-cards .eyebrow")].map(e => e.textContent).join(" | "));
  win.close();
}
{
  const { doc, win } = await load("packages.html");
  ok("packages: labels show a separator, not an escaped entity",
     [...doc.querySelectorAll("#packages .eyebrow")].every(e => !/&|middot/.test(e.textContent)),
     [...doc.querySelectorAll("#packages .eyebrow")].map(e => e.textContent).join(" | "));
  win.close();
}

console.log("=== CSS ===");
{
  const css = fs.readFileSync(process.env.CSS, "utf8");
  ok("css: .wrap gutter", /\.wrap\s*\{[^}]*padding-left:\s*20px/.test(css));
  // .hero and .section sit on the same element as .wrap. A `padding` shorthand
  // on them zeroes the side gutter -- which is exactly what happened, and the
  // check above still passed because the rule existed. Layout is measured
  // separately with a real browser (gutter.mjs); this catches the cause.
  ok("css: .hero and .section never use the padding shorthand",
     !/\.(hero|section)\s*\{[^}]*\bpadding:\s/.test(css));
  /* This design commits to a single dark palette -- a neon-sign look rendered
     on white is a different design wearing the same markup. What must then be
     true is different from a two-theme site: the choice has to be DECLARED so
     native controls, scrollbars and autofill follow, and no colour may be
     defined only inside a media query. */
  const twoTheme = /:root\[data-theme="dark"\]/.test(css) &&
                   /:root:not\(\[data-theme="light"\]\)/.test(css);
  if (twoTheme) {
    ok("css: color-scheme in both dark branches", (css.match(/color-scheme:\s*dark/g) || []).length >= 2);
  } else {
    ok("css: a single-theme design declares its color-scheme on bare :root",
       /:root\s*\{[^}]*color-scheme:\s*(light|dark)/s.test(css));
    ok("css: the palette is defined on bare :root, not only in a media query",
       /:root\s*\{[^}]*--bg:/s.test(css) && /:root\s*\{[^}]*--ink:/s.test(css));
    ok("css: no prefers-color-scheme query quietly redefining the palette",
       !/@media[^{]*prefers-color-scheme/.test(css));
    ok("css: the page background is white", /:root\s*\{[^}]*--bg:\s*#fff(fff)?\b/si.test(css));
    ok("css: forced higher contrast is honoured rather than ignored",
       /@media[^{]*prefers-contrast:\s*more/.test(css));
  }
  ok("css: fonts are self-hosted, not fetched from a third party",
     !/fonts\.googleapis\.com|fonts\.gstatic\.com|@import/.test(css) &&
     /url\("\.\.\/fonts\//.test(css));
  ok("css: every @font-face swaps rather than blocking render",
     (css.match(/@font-face/g) || []).length === (css.match(/font-display:\s*swap/g) || []).length);
  ok("css: display face has a real fallback stack, not a bare name",
     /--font-display:[^;]*(Impact|sans-serif)/s.test(css));
  ok("css: body background explicit", /body\s*\{[^}]*background:\s*var\(--bg\)/.test(css));
  ok("css: focus-visible kept", /:focus-visible/.test(css));
  ok("css: reduced motion respected", /prefers-reduced-motion/.test(css));
  ok("css: images capped", /img\s*\{[^}]*max-width:\s*100%/.test(css));
  ok("css: grids collapse on narrow screens", /minmax\(\s*2\d\dpx/.test(css));
  ok("css: no min-width wider than a phone",
     !/min-width:\s*(4[5-9]\d|[5-9]\d\d|\d{4,})px/.test(css.replace(/@media[^{]*\{/g, "")));
  ok("css: tabular numerals on cart quantities", /font-variant-numeric:\s*tabular-nums/.test(css));
}

console.log("\n" + "=".repeat(62));
console.log(`PASS ${pass}   FAIL ${fail}`);
if (fails.length) { console.log("\nFailures:"); fails.forEach(f => console.log("  x " + f)); }
console.log("=".repeat(62));
process.exit(fail ? 1 : 0);
