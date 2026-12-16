/* ============================================================================
   Vercel function: GET /api/health
   ============================================================================
   Confirms a deploy actually went out and that the function can read the
   catalog. Reports the product count and whether shipping is configured.

   It says nothing about the Stripe key, deliberately: a health check that
   reports on a secret is a health check that leaks.
   ========================================================================= */

import { health } from "../lib/checkout-core.js";

export const config = { runtime: "edge" };

export default function handler() {
  const r = health();
  return new Response(JSON.stringify(r.body), {
    status: r.status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
