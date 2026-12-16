/* thanks.html only. Kept in a file rather than inline so the Content-Security-Policy
   can refuse inline scripts entirely -- see vercel.json. */

// Stripe appends the session id to this URL. It is shown so a customer has
// something to quote, and emptied from the address bar afterwards so the
// reference is not left sitting in browser history or a shared link.
(function () {
  function run() {
    var id = new URLSearchParams(location.search).get("session");
    var el = document.getElementById("order-ref");
    if (id && el) {
      el.textContent = "Reference: " + id.slice(0, 24);
      history.replaceState(null, "", location.pathname);
    }
    // The order is paid, so the cart it came from is finished with.
    try { localStorage.removeItem("mcm:cart:v1"); } catch (e) { /* nothing to clear */ }
    Array.prototype.forEach.call(document.querySelectorAll(".cart-count"), function (n) { n.hidden = true; });
  }
  // Checked as well as awaited. As an inline script this ran in parse order;
  // as a file it can arrive after store.js has already fired shop:ready, and a
  // listener registered then never runs -- which left the gallery blank the
  // moment it moved out of the HTML.
  if (window.SHOP) run();
  else document.addEventListener("shop:ready", run, { once: true });
})();
