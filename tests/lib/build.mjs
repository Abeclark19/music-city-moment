/* Builds throwaway copies of the site for the tests to run against.

   The site's code is tested against FROZEN sample content in tests/fixtures,
   never against data/catalog.json and data/site.js directly. Otherwise filling
   in the real packages and prices would fail half the suite -- not because
   anything broke, but because the content stopped matching what the tests
   expected. The real content gets its own, content-agnostic check. */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";

export const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const FIXTURES = path.join(REPO, "tests", "fixtures");
const SKIP = new Set(["tests", "node_modules", ".git", ".github", ".vercel", ".wrangler"]);

export function tmp(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `mcm-${label}-`));
}

export function fixtureCatalog(patch) {
  const c = JSON.parse(fs.readFileSync(path.join(FIXTURES, "catalog.json"), "utf8"));
  if (patch) patch(c);
  return c;
}

// A full copy of the site with the fixture content swapped in.
export function siteCopy(label, { patch } = {}) {
  const dir = tmp(label);
  fs.cpSync(REPO, dir, { recursive: true, filter: src => !SKIP.has(path.basename(src)) || path.dirname(src) !== REPO });
  fs.copyFileSync(path.join(FIXTURES, "site.js"), path.join(dir, "data", "site.js"));
  fs.writeFileSync(path.join(dir, "data", "catalog.json"), JSON.stringify(fixtureCatalog(patch), null, 2));
  return dir;
}

// Bundles the checkout (Worker wrapper and both Vercel functions) against a
// given catalog, the same way wrangler and Vercel would.
export async function buildCheckout(label, catalog) {
  const dir = tmp(label);
  for (const d of ["lib", "api", "worker/src", "data"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.copyFileSync(path.join(REPO, "lib/checkout-core.js"), path.join(dir, "lib/checkout-core.js"));
  fs.copyFileSync(path.join(REPO, "worker/src/index.js"), path.join(dir, "worker/src/index.js"));
  for (const f of ["checkout.js", "health.js"]) fs.copyFileSync(path.join(REPO, "api", f), path.join(dir, "api", f));
  fs.writeFileSync(path.join(dir, "data/catalog.json"), JSON.stringify(catalog, null, 2));
  const out = {};
  for (const [name, entry] of [["worker", "worker/src/index.js"], ["checkout", "api/checkout.js"], ["health", "api/health.js"]]) {
    out[name] = path.join(dir, `${name}.bundle.mjs`);
    await esbuild.build({ entryPoints: [path.join(dir, entry)], bundle: true, format: "esm",
                          platform: "neutral", outfile: out[name], logLevel: "error" });
  }
  return out;
}
