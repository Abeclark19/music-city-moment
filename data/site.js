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
  tagline: "Photo magnets and portraits, made at your event while guests wait",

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
     Event enquiries. A static page cannot send mail, so by default this
     composes an email and hands it to the visitor's own mail app, and says so
     above the button. Nothing is silently dropped.

     Paste a scheduling link into booking_url and the "Check your date" buttons
     point there instead.
     --------------------------------------------------------------------- */

  booking_url: "",
  enquiries: { mode: "mailto", endpoint: "" },

  /* --- shop checkout ------------------------------------------------------
     The URL of the checkout Worker in worker/. Until this is set, the cart
     works but the Pay button is disabled and says why -- which is correct: a
     buy button that fails silently is worse than one that is honestly off.

     Deploy the Worker (see worker/README.md), then paste its URL here, e.g.
     "https://music-city-moment-checkout.YOURNAME.workers.dev".

     There is no key in this file and there never should be. A static site
     cannot hold a secret: anything here is readable by every visitor.
     --------------------------------------------------------------------- */

  checkout: {
    endpoint: "",
  },
};
