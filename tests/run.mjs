/* One command for everything:   cd tests && npm install && npm test

   Builds what each suite needs into a temporary folder, starts local servers
   that behave like Vercel and like GitHub Pages, runs the suites, and exits
   non-zero if anything failed. Nothing here touches the network, Stripe, or
   the live site. */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { REPO, tmp, siteCopy, fixtureCatalog, buildCheckout } from "./lib/build.mjs";
import { serve } from "./lib/server.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const results = [];

// Suites run as child processes, launched WITHOUT blocking. The local servers
// live in this process; spawnSync would freeze it, so the servers could not
// answer the very suite that was waiting on them -- a deadlock, which is what
// the first version of this file did.
function suite(name, file, env) {
  console.log(`\n${"=".repeat(70)}\n${name}\n${"=".repeat(70)}`);
  return new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(HERE, "suites", file)],
                        { stdio: "inherit", env: { ...process.env, ...env } });
    const timer = setTimeout(() => { console.log(`\n  ${name}: TIMED OUT after 5 minutes`); child.kill(); }, 5 * 60 * 1000);
    child.on("exit", code => {
      clearTimeout(timer);
      results.push([name, code === 0 ? "pass" : "FAIL"]);
      resolve();
    });
  });
}

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  for (const c of ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                   "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
                   "/usr/bin/chromium", "/usr/bin/chromium-browser"])
    if (fs.existsSync(c)) return c;
  return null;
}

const withShipping = mode => c => { c.shipping = { ...c.shipping, mode, flat_cents: mode === "pickup" ? null : 795,
                                                   free_over_cents: mode === "free_over" ? 7500 : null }; };

// --- checkout: the Worker wrapper, once per shipping configuration ---------
const wtest = tmp("worker");
for (const [name, patch] of [
  ["unconfigured", c => { c.shipping = { ...c.shipping, mode: null }; }],
  ["flat", withShipping("flat")],
  ["freeover", withShipping("free_over")],
  ["pickup", c => { withShipping("pickup")(c); c.products[0].stock = 0; }],
]) {
  const b = await buildCheckout("w-" + name, fixtureCatalog(patch));
  fs.mkdirSync(path.join(wtest, name));
  fs.copyFileSync(b.worker, path.join(wtest, name, "bundle.mjs"));
}
await suite("Checkout, as a Cloudflare Worker", "checkout-worker.mjs", { WTEST: wtest });

// --- checkout: the Vercel functions ----------------------------------------
const flat = await buildCheckout("v-flat", fixtureCatalog(withShipping("flat")));
await suite("Checkout, as Vercel functions", "checkout-vercel.mjs", { V_CHECKOUT: flat.checkout, V_HEALTH: flat.health });

// --- booking enquiries, to the cockpit --------------------------------------
await suite("Booking enquiries, to the cockpit", "enquiry.mjs", {});

// --- the pages, on both hosts ----------------------------------------------
const site = siteCopy("site");
const broken = siteCopy("broken", { patch: c => {
  c.products[0].price_cents = 24;               // dollars where cents belong
  c.products[1].id = c.products[0].id;          // duplicate id
  c.products[2].stock = "a few";                // not a number
  c.shipping.mode = "whenever";                 // not a mode
}});
const siteApi = await buildCheckout("site-api", JSON.parse(fs.readFileSync(path.join(site, "data/catalog.json"), "utf8")));
const api = { checkout: (await import(siteApi.checkout)).default, health: (await import(siteApi.health)).default };

const vercel = await serve(site, { mode: "vercel", api });
const pages = await serve(site, { mode: "pages", prefix: "/music-city-moment" });
const brokenSrv = await serve(broken, { mode: "pages" });
const pageEnv = { CSS: path.join(REPO, "assets/css/site.css"), CATALOG: path.join(site, "data/catalog.json"),
                  WORKER_BUNDLE: flat.worker, BROKEN_BASE: brokenSrv.base };
await suite("Pages, served like Vercel (checkout function present)", "pages.mjs", { ...pageEnv, BASE: vercel.base });
await suite("Pages, served like GitHub Pages (files only)", "pages.mjs", { ...pageEnv, BASE: pages.base });

// --- real browser ------------------------------------------------------------
const chrome = findChrome();
if (chrome) await suite("Layout and security policy, in real Chrome", "layout.mjs", { BASE: vercel.base, CHROME_PATH: chrome });
else {
  console.log("\nNo Chrome found: layout and security-policy checks NOT RUN. Set CHROME_PATH to run them.");
  results.push(["Layout and security policy, in real Chrome", process.env.REQUIRE_BROWSER ? "FAIL (no Chrome)" : "skipped"]);
}

// --- the real content -------------------------------------------------------
const real = await serve(REPO, { mode: "vercel" });
await suite("Real content in data/", "content.mjs", { BASE: real.base });

for (const s of [vercel, pages, brokenSrv, real]) await s.close();

console.log(`\n${"=".repeat(70)}\nSUMMARY`);
for (const [n, r] of results) console.log(`  ${r.padEnd(8)} ${n}`);
process.exit(results.some(([, r]) => r.startsWith("FAIL")) ? 1 : 0);
