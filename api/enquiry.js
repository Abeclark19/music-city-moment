/* ============================================================================
   Vercel function: /api/enquiry
   ============================================================================
   The booking form posts here, and this forwards the enquiry to the Music
   City Moment cockpit, where it arrives as a new event.

     GET   -> { ok, configured }   the form asks first, and falls back to the
                                    email handoff if this is not connected
     POST  -> forwards the enquiry; { ok: true } once the cockpit has it

   Environment variables, set in the Vercel dashboard for THIS project:

     COCKPIT_URL     the cockpit's address, e.g. https://mcm-cockpit.vercel.app
     INTAKE_SECRET   secret; the same value as INTAKE_SECRET on the cockpit

   The secret stays on the server. The browser only ever talks to this site,
   so the page's security policy needs no new address.
   ========================================================================= */

export const config = { runtime: "edge" };

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

const FIELDS = ["name", "email", "phone", "date", "type", "venue", "guests", "package_id", "message"];

export default async function handler(request) {
  const base = (process.env.COCKPIT_URL || "").replace(/\/+$/, "");
  const secret = process.env.INTAKE_SECRET || "";
  // Names what is wrong with the setup, never the values themselves.
  const problems = [];
  if (!base) problems.push("COCKPIT_URL is not set");
  else if (!/^https:\/\/[^/\s]+/.test(base)) problems.push("COCKPIT_URL must start with https://");
  if (!secret) problems.push("INTAKE_SECRET is not set");
  else if (secret.length < 16) problems.push("INTAKE_SECRET is too short");
  const configured = problems.length === 0;

  if (request.method === "GET") return json({ ok: true, configured, ...(configured ? {} : { problems }) });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);

  // Same-origin browsers send no Origin; a stated foreign one is refused.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Cross-site request refused." }, 403);
  if (!configured) return json({ error: "Enquiries are not connected yet." }, 503);

  const raw = await request.text();
  if (raw.length > 20000) return json({ error: "That message is too long." }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "Please try again." }, 400); }
  if (!body || typeof body !== "object") return json({ error: "Please try again." }, 400);

  // A field people cannot see. Bots fill it in; they get a polite nothing.
  if (body.website) return json({ ok: true });

  const out = {};
  for (const k of FIELDS) if (body[k] != null && body[k] !== "") out[k] = String(body[k]).slice(0, 4000);

  let res;
  try {
    res = await fetch(`${base}/api/intake/enquiry`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-intake-secret": secret },
      body: JSON.stringify(out),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) {
    console.error("cockpit unreachable", String(e));
    return json({ error: "Your enquiry could not be sent." }, 502);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 400) return json({ error: data.error || "Please check the form." }, 400);
  if (!res.ok) {
    console.error("cockpit refused", res.status, JSON.stringify(data).slice(0, 300));
    return json({ error: "Your enquiry could not be sent." }, 502);
  }
  return json({ ok: true });
}
