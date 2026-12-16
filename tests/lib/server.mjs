/* A small static server that behaves like the two real hosts.

   vercel mode   applies the headers from vercel.json (so the Content-Security-
                 Policy is actually enforced in the browser tests), serves
                 404.html with a 404 status, and mounts the real api/ functions.
   pages mode    files only, under a /music-city-moment/ prefix, exactly as
                 GitHub Pages serves a project site.

   Both hosts are emulated because the site deliberately behaves differently
   on each -- the Pay button is live on one and honestly disabled on the other
   -- and a test that only knows one host is wrong about the other. */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", c => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export async function serve(root, { mode = "vercel", api = null, prefix = "" } = {}) {
  root = path.resolve(root);
  const rules = [];
  if (mode === "vercel") {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
    // Vercel sources are path patterns; the ones this repo uses are also valid
    // anchored regular expressions, which is all that is needed here.
    for (const r of cfg.headers || []) rules.push({ re: new RegExp("^" + r.source + "$"), headers: r.headers });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      let p = decodeURIComponent(url.pathname);
      if (prefix) {
        if (!p.startsWith(prefix + "/") && p !== prefix) { res.writeHead(404); return res.end("not found"); }
        p = p.slice(prefix.length) || "/";
      }
      const head = {};
      for (const r of rules) if (r.re.test(p)) for (const h of r.headers) head[h.key] = h.value;

      if (api && p.startsWith("/api/")) {
        const fn = api[p.slice(5).replace(/\/+$/, "")];
        if (fn) {
          const body = await readBody(req);
          const request = new Request("http://localhost" + req.url, {
            method: req.method, headers: req.headers,
            body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
          });
          const r = await fn(request);
          res.writeHead(r.status, { ...head, ...Object.fromEntries(r.headers) });
          return res.end(Buffer.from(await r.arrayBuffer()));
        }
      }

      if (p.endsWith("/")) p += "index.html";
      const file = path.join(root, p);
      if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { ...head, "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
        return res.end(fs.readFileSync(file));
      }
      const nf = path.join(root, "404.html");
      if (mode === "vercel" && fs.existsSync(nf)) {
        res.writeHead(404, { ...head, "content-type": TYPES[".html"] });
        return res.end(fs.readFileSync(nf));
      }
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
    } catch (e) {
      res.writeHead(500); res.end(String(e && e.stack || e));
    }
  });

  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}${prefix}`;
  return { base, close: () => new Promise(r => server.close(r)) };
}
