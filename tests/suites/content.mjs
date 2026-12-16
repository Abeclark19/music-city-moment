/* The REAL content in data/site.js and data/catalog.json.

   Deliberately says nothing about which packages or products exist, or what
   they cost: that is content, and it is meant to change. It checks only that
   whatever is in there loads cleanly -- the site's own validator finds no
   problem, no page throws, and nothing renders as NaN, undefined or [object
   Object]. This is the check that should fail when a comma goes missing. */

import { JSDOM, VirtualConsole } from "jsdom";

const BASE = process.env.BASE;
let pass = 0, fail = 0; const fails = [];
const ok = (n, c, d) => c ? pass++ : (fail++, fails.push(n + (d ? "  ->  " + d : "")));

async function ready(win, test, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { if (test(win)) return true; } catch {} await new Promise(r => setTimeout(r, 25)); }
  return false;
}
function visibleText(doc) {
  const c = doc.body.cloneNode(true);
  c.querySelectorAll("script, style, template").forEach(n => n.remove());
  return c.textContent;
}

for (const p of ["index.html", "packages.html", "gallery.html", "shop.html", "cart.html",
                 "book.html", "about.html", "thanks.html"]) {
  const errors = [];
  const vc = new VirtualConsole().on("jsdomError", e => errors.push(String(e?.message || e)));
  const dom = await JSDOM.fromURL(BASE + "/" + p, { runScripts: "dangerously", resources: "usable", virtualConsole: vc });
  const win = dom.window, doc = win.document;
  await ready(win, w => !!w.SHOP);
  ok(`${p}: loads with no script errors`, errors.length === 0, errors.join(" | "));
  ok(`${p}: the store started`, !!win.SHOP);
  ok(`${p}: the site's own validator finds no problem in the real data`,
     win.SHOP && win.SHOP.problems.length === 0, win.SHOP && win.SHOP.problems.join(" | "));
  const text = visibleText(doc);
  ok(`${p}: nothing renders as NaN, undefined or [object Object]`,
     !/\bNaN\b|\bundefined\b|\[object Object\]/.test(text),
     (text.match(/.{0,30}(\bNaN\b|\bundefined\b|\[object Object\]).{0,30}/) || [])[0]);
  win.close();
}

// Each product page in the real catalog renders its own item.
{
  const dom = await JSDOM.fromURL(BASE + "/shop.html", { runScripts: "dangerously", resources: "usable" });
  await ready(dom.window, w => !!w.SHOP);
  const products = dom.window.SHOP ? dom.window.SHOP.products : [];
  dom.window.close();
  for (const prod of products) {
    const d = await JSDOM.fromURL(BASE + "/product.html?id=" + encodeURIComponent(prod.id), { runScripts: "dangerously", resources: "usable" });
    await ready(d.window, w => !!w.SHOP && d.window.document.querySelector("#product h1"));
    const h1 = d.window.document.querySelector("#product h1");
    ok(`product "${prod.id}" has a working page`, h1 && h1.textContent === prod.name, h1 && h1.textContent);
    d.window.close();
  }
}

console.log(`\nreal content: PASS ${pass}   FAIL ${fail}`);
fails.forEach(f => console.log("  x " + f));
process.exit(fail ? 1 : 0);
