/* ============================================================================
   Vercel function: POST /api/checkout
   ============================================================================
   All the logic is in ../lib/checkout-core.js, shared with the Cloudflare
   Worker so the rules exist exactly once.

   This runs on the Edge runtime, which speaks the same Request/Response
   objects as a Worker — which is why one shared module serves both.

   Environment variables, set in the Vercel dashboard:

     STRIPE_SECRET_KEY   secret. Never a plain variable, never in the repo.
     SITE_URL            https://music-city-moment.vercel.app   (the real domain, once there is one)
     ALLOWED_ORIGINS     https://music-city-moment.vercel.app

   Because this is served from the same domain as the site, the browser sends
   no Origin header and there is no CORS round trip at all. That is the main
   practical advantage of hosting the checkout beside the pages.
   ========================================================================= */

import { handle } from "../lib/checkout-core.js";

export const config = { runtime: "edge" };

export default function handler(request) {
  return handle(request, {
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    SITE_URL: process.env.SITE_URL,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
  });
}
