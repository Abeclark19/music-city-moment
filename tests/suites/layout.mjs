/* Real-browser checks: things a DOM emulator cannot see because it does no
   layout and enforces no security policy.

   - every .wrap keeps its side gutter at phone width (a `padding` shorthand on
     a class sharing the element once zeroed it on 16 sections; the CSS rule
     still existed, so only measuring the rendered page caught it)
   - nothing overflows horizontally at phone or desktop width
   - every page runs under the live Content-Security-Policy with no blocked
     resource and no script error, including the cart after an add-to-cart */

import puppeteer from "puppeteer-core";

const BASE = process.env.BASE;
const CHROME = process.env.CHROME_PATH;
let pass = 0, fail = 0; const fails = [];
const ok = (n, c, d) => c ? pass++ : (fail++, fails.push(n + (d ? "  ->  " + d : "")));

const PAGES = ["index.html", "packages.html", "gallery.html", "shop.html",
  "product.html?id=placeholder-magnet-set", "cart.html", "book.html?package=placeholder-wedding",
  "about.html", "thanks.html"];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });

for (const width of [390, 1280]) {
  for (const p of [...PAGES, "no-such-page"]) {
    const page = await browser.newPage();
    await page.setViewport({ width, height: 900, isMobile: width === 390, hasTouch: width === 390 });
    const errors = [];
    page.on("pageerror", e => errors.push(String(e.message).slice(0, 160)));
    page.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) errors.push(m.text().slice(0, 160)); });
    await page.evaluateOnNewDocument(() => {
      window.__csp = [];
      document.addEventListener("securitypolicyviolation", e =>
        window.__csp.push(`${e.violatedDirective} blocked ${e.blockedURI || "inline"}`));
    });
    const res = await page.goto(BASE + "/" + p, { waitUntil: "networkidle0" });
    const tag = `${width}px ${p}`;

    if (p === "no-such-page") ok(`${tag}: missing page answers 404`, res.status() === 404, "status " + res.status());
    else ok(`${tag}: loads`, [200, 304].includes(res.status()), "status " + res.status());

    if (p === "shop.html") {
      await page.click('[data-add="placeholder-magnet-set"]');
      await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
      await new Promise(r => setTimeout(r, 600));
    }

    const m = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const noGutter = [...document.querySelectorAll(".wrap")]
        .map(w => ({ cls: w.className, l: parseFloat(getComputedStyle(w).paddingLeft), r: parseFloat(getComputedStyle(w).paddingRight) }))
        .filter(w => w.l < 16 || w.r < 16);
      return { vw, sw: document.documentElement.scrollWidth, noGutter, csp: window.__csp };
    });
    ok(`${tag}: no horizontal overflow`, m.sw <= m.vw, `page ${m.sw}px wide in a ${m.vw}px viewport`);
    if (width === 390) ok(`${tag}: every .wrap keeps a side margin`, m.noGutter.length === 0,
      m.noGutter.map(w => `"${w.cls}" ${w.l}/${w.r}px`).join(", "));
    ok(`${tag}: nothing blocked by the Content-Security-Policy`, m.csp.length === 0, m.csp.join(" | "));
    ok(`${tag}: no script errors`, errors.length === 0, errors.join(" | "));
    await page.close();
  }
}
await browser.close();

console.log(`\nlayout & policy, real Chrome: PASS ${pass}   FAIL ${fail}`);
fails.forEach(f => console.log("  x " + f));
process.exit(fail ? 1 : 0);
