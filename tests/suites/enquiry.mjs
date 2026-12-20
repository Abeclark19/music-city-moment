/* Booking enquiries, from the form to the cockpit.

   1. api/enquiry.js on its own, with the cockpit stubbed: it forwards with the
      secret, reports whether it is connected, refuses cross-site posts, drops
      bot submissions, and never claims a send that did not happen.
   2. book.js in a browser (jsdom): it uses the endpoint only when the
      endpoint says it is connected, and falls back to the email handoff
      everywhere else — including the GitHub Pages copy, which has no /api. */

import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
import { JSDOM, VirtualConsole } from "jsdom";
import { REPO, tmp, siteCopy } from "../lib/build.mjs";
import { serve } from "../lib/server.mjs";

let pass = 0, fail = 0; const fails = [];
const ok = (n, c, d) => c ? pass++ : (fail++, fails.push(n + (d ? "  ->  " + d : "")));
const eq = (n, g, w) => ok(n, g === w, `got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`);

const dir = tmp("enquiry");
const bundle = path.join(dir, "enquiry.bundle.mjs");
await esbuild.build({ entryPoints: [path.join(REPO, "api/enquiry.js")], bundle: true, format: "esm", platform: "neutral", outfile: bundle, logLevel: "error" });
const enquiry = (await import(bundle)).default;

const SECRET = "intake_" + "s".repeat(30);
const realFetch = globalThis.fetch;
let sent = [], reply = () => Response.json({ ok: true, id: 7 });
globalThis.fetch = async (u, init) => {
  if (String(u).startsWith("https://cockpit.example")) { sent.push({ url: String(u), init }); return reply(); }
  return realFetch(u, init);
};
const post = (body, headers = {}) => enquiry(new Request("https://site.example/api/enquiry", {
  method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
}));
const FORM = { name: "Riley", email: "riley@example.com", date: "2027-09-18", guests: "about 150", message: "Hi", package_id: "placeholder-wedding", website: "" };

console.log("=== the function, not connected ===");
{
  delete process.env.COCKPIT_URL; delete process.env.INTAKE_SECRET;
  const g = await (await enquiry(new Request("https://site.example/api/enquiry"))).json();
  eq("reports not configured", g.configured, false);
  eq("and says which settings are missing", (g.problems || []).join("; "), "COCKPIT_URL is not set; INTAKE_SECRET is not set");
  const r = await post(FORM);
  eq("refuses to pretend", r.status, 503);
  eq("nothing forwarded", sent.length, 0);
  process.env.COCKPIT_URL = "http://cockpit.example"; process.env.INTAKE_SECRET = SECRET;
  const plain = await (await enquiry(new Request("https://site.example/api/enquiry"))).json();
  eq("a plain-http cockpit does not count as connected", plain.configured, false);
  ok("and the reason names the setting, not its value", plain.problems?.[0] === "COCKPIT_URL must start with https://" && !JSON.stringify(plain).includes(SECRET));
}

console.log("=== the function, connected ===");
{
  process.env.COCKPIT_URL = "https://cockpit.example/"; process.env.INTAKE_SECRET = SECRET;
  const g = await (await enquiry(new Request("https://site.example/api/enquiry"))).json();
  eq("reports configured", g.configured, true);
  ok("and nothing else", Object.keys(g).sort().join() === "configured,ok", JSON.stringify(g));

  sent = [];
  const r = await post(FORM);
  eq("forwards and says so", r.status, 200);
  eq("one call to the cockpit", sent.length, 1);
  eq("to its intake address", sent[0]?.url, "https://cockpit.example/api/intake/enquiry");
  eq("with the secret", sent[0]?.init.headers["x-intake-secret"], SECRET);
  const fwd = JSON.parse(sent[0]?.init.body || "{}");
  eq("carries the enquiry", fwd.name, "Riley");
  eq("passes guests through as typed", fwd.guests, "about 150");
  ok("does not forward the spam-trap field", !("website" in fwd));
  ok("never echoes the secret to the browser", !(await r.clone().text()).includes(SECRET));

  sent = [];
  const bot = await post({ ...FORM, website: "http://spam.example" });
  eq("a filled spam trap gets a polite 200", bot.status, 200);
  eq("but nothing is forwarded", sent.length, 0);

  const cross = await post(FORM, { origin: "https://evil.example" });
  eq("cross-site post refused", cross.status, 403);
  const same = await post(FORM, { origin: "https://site.example" });
  eq("same-origin post accepted", same.status, 200);

  eq("junk body refused", (await post("{nope")).status, 400);
  eq("oversized body refused", (await post({ ...FORM, message: "x".repeat(25000) })).status, 413);

  reply = () => Response.json({ error: "email is not a valid email address" }, { status: 400 });
  const v = await post(FORM);
  eq("the cockpit's validation message reaches the visitor", (await v.json()).error, "email is not a valid email address");

  reply = () => Response.json({ error: "INTAKE_SECRET is not set" }, { status: 503 });
  const down = await post(FORM);
  eq("a cockpit fault is a failure, not a success", down.status, 502);
  ok("and does not leak the cockpit's detail", !/INTAKE_SECRET/.test(await down.text()));

  reply = () => { throw new TypeError("fetch failed"); };
  eq("an unreachable cockpit is a failure", (await post(FORM)).status, 502);
  reply = () => Response.json({ ok: true, id: 7 });
}
globalThis.fetch = realFetch;

console.log("=== the form, in a browser ===");
const site = siteCopy("enq-site");
const sitejs = path.join(site, "data", "site.js");
fs.writeFileSync(sitejs, fs.readFileSync(sitejs, "utf8").replace(
  /enquiries:\s*\{[^}]*\}/, 'enquiries: { mode: "endpoint", endpoint: "/api/enquiry" }'));

let posted = [], connected = true;
const stubApi = {
  enquiry: async (req) => {
    if (req.method === "GET") return Response.json({ ok: true, configured: connected });
    posted.push(await req.json());
    return Response.json({ ok: true });
  },
};
const live = await serve(site, { mode: "vercel", api: stubApi });
const pages = await serve(site, { mode: "pages", prefix: "/music-city-moment" });

async function book(base) {
  const errors = [];
  const vc = new VirtualConsole().on("jsdomError", (e) => errors.push(String(e?.message || e)));
  const dom = await JSDOM.fromURL(base + "/book.html", {
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc,
    // jsdom has no fetch; give it Node's, resolving relative URLs like a browser.
    beforeParse(win) { win.fetch = (u, o) => realFetch(new URL(u, win.location.href), o); },
  });
  const w = dom.window, d = w.document;
  const until = async (f, ms = 5000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 25)); } return true; };
  await until(() => /./.test(d.getElementById("enquiry-note").textContent));
  return { w, d, until, errors };
}
function fill(d) {
  const set = (id, v) => { d.getElementById(id).value = v; };
  set("f_name", "Riley Park"); set("f_email", "riley@example.com"); set("f_date", "2027-09-18");
  set("f_guests", "150"); set("f_message", "Barn wedding");
}

{
  const { d, until, errors } = await book(live.base);
  ok("connected: says it sends straight to us", /straight to us/.test(d.getElementById("enquiry-note").textContent), d.getElementById("enquiry-note").textContent);
  ok("the spam trap is labelled, so the every-field-has-a-label rule holds", !!d.querySelector('label[for="f_website"]'));
  fill(d);
  d.getElementById("enquiry").dispatchEvent(new d.defaultView.Event("submit", { cancelable: true }));
  await until(() => !d.getElementById("enquiry-result").hidden);
  eq("the enquiry reached the endpoint", posted.length, 1);
  eq("with what was typed", posted[0]?.email, "riley@example.com");
  eq("and an empty spam trap", posted[0]?.website, "");
  ok("the visitor is told it was sent", /Enquiry sent/.test(d.getElementById("enquiry-result").textContent));
  eq("no script errors", errors.join(" | "), "");
}
{
  connected = false; posted = [];
  const { d } = await book(live.base);
  ok("not connected: falls back to the email handoff", /email app/.test(d.getElementById("enquiry-note").textContent), d.getElementById("enquiry-note").textContent);
  connected = true;
}
{
  const { d } = await book(pages.base);
  ok("GitHub Pages (no /api): falls back to the email handoff", /email app/.test(d.getElementById("enquiry-note").textContent), d.getElementById("enquiry-note").textContent);
  ok("and the send button works", !d.querySelector('#enquiry button[type="submit"]').disabled);
}
await live.close(); await pages.close();

console.log("\n" + "=".repeat(62));
console.log(`PASS ${pass}   FAIL ${fail}`);
if (fails.length) { console.log("\nFailures:"); fails.forEach((f) => console.log("  x " + f)); }
console.log("=".repeat(62));
process.exit(fail ? 1 : 0);
