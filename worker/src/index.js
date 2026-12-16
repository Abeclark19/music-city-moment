/* ============================================================================
   Cloudflare Worker wrapper.
   ============================================================================
   All the logic is in ../../lib/checkout-core.js, shared with the Vercel
   function in api/checkout.js so the rules exist exactly once.

   This is the alternative host. If the site is served from Vercel, use
   api/checkout.js instead and leave this undeployed — see worker/README.md.
   ========================================================================= */

import { handle } from "../../lib/checkout-core.js";

export default {
  fetch(request, env) {
    return handle(request, env);
  },
};
