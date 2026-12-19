/* ============================================================================
   SITE SETTINGS — edit this file first. No prices live here.
   ============================================================================
   Prices, packages and products are all in data/catalog.json, because the
   checkout Worker reads that same file. Keeping money out of this file is what
   stops the site and the server ever disagreeing about an amount.

   Replace the values between the quotes; leave the names on the left alone.
   Anything still reading "Placeholder" or "example.com" makes the orange
   banner appear on every page.
   ========================================================================= */

window.SITE = {
  name: "Music City Moment",
  kicker: "Nashville, TN",
  // One phrase between *asterisks* glows like neon in the hero headline.
  // Everywhere else the asterisks are simply stripped.
  tagline: "Photo magnets and portraits, made *while your guests wait*",

  // One sentence for search results and link previews. Worth writing properly.
  description:
    "Placeholder description. Replace with one sentence about what you make, " +
    "at what kind of events, and where you cover.",

  legal_name: "",
  home_state: "TN",

  /* --- contact ---------------------------------------------------------- */

  email: "hello@example.com",
  phone: "",
  // How far you travel. Couples and event planners check this before anything.
  service_area: "Replace with the area you cover, and what you charge beyond it.",

  social: {
    instagram: "",
    facebook: "",
    tiktok: "",
  },

  /* --- bookings ----------------------------------------------------------
     Event enquiries go to /api/enquiry, which forwards them to the Music City
     Moment cockpit. The form asks that endpoint first; until it answers
     "connected" (COCKPIT_URL and INTAKE_SECRET set in Vercel) — and always on
     the GitHub Pages copy — it falls back to composing an email in the
     visitor's own mail app, and says so above the button. Nothing is silently
     dropped either way.

     Paste a scheduling link into booking_url and the "Check your date" buttons
     point there instead.
     --------------------------------------------------------------------- */

  booking_url: "",
  enquiries: { mode: "endpoint", endpoint: "/api/enquiry" },

  /* --- shop checkout ------------------------------------------------------
     Where the checkout function lives.

       "/api"                     the function in this repo, deployed with the
                                  site on Vercel. Same origin, so there is no
                                  CORS round trip at all. This is the default.
       "https://....workers.dev"  a Cloudflare Worker instead (see worker/).

     A relative endpoint only exists on a host that runs server code. The cart
     checks before enabling the Pay button, so the GitHub Pages mirror -- which
     serves files and nothing else -- says so plainly instead of offering a
     button that 404s.

     There is no key in this file and there never should be. A static site
     cannot hold a secret: anything here is readable by every visitor. The
     Stripe key is an environment variable on Vercel.
     --------------------------------------------------------------------- */

  checkout: {
    endpoint: "/api",
  },
};
