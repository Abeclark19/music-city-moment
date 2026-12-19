/* ============================================================================
   Checkout — the Pay button on the cart page.
   ============================================================================
   Loaded only on cart.html, after store.js.

   WHAT THIS SENDS: { items: [{ id, qty }], attempt }. No price, no
   subtotal, no total. The Worker looks up every amount itself. `attempt` is
   a random id made once per page, so a double-click is one payment page but
   two customers with the same cart never share one.

   This is not belt-and-braces. Anyone can open dev tools and change a number
   before it is sent. If the server trusted it, the charge would be whatever
   the buyer typed, and the order would look entirely normal in Stripe. The
   browser is not allowed an opinion about money.
   ========================================================================= */

(function () {
  "use strict";

  var SITE = window.SITE || {};
  var endpoint = (SITE.checkout && SITE.checkout.endpoint) || "";
  var attempt = (function () {
    var b = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(b);
    else for (var i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  })();

  function host() { return document.getElementById("checkout-host"); }

  function render() {
    var el = host();
    if (!el) return;

    // No endpoint means no checkout. Say so plainly: a Pay button that fails
    // when pressed is worse than one that is honestly switched off.
    if (!endpoint) {
      el.innerHTML =
        '<button class="btn" style="width:100%" disabled>Checkout not connected</button>' +
        '<div class="notice" style="margin-bottom:0"><strong>The shop cannot take payment yet.</strong>' +
        "No checkout endpoint is set in <code>data/site.js</code>. Deploy the Worker in " +
        "<code>worker/</code> and paste its URL there. Until then, nobody can be charged — " +
        "which is the right behaviour for an unfinished shop." +
        (SITE.email
          ? ' To order in the meantime, write to <a href="mailto:' + SITE.email + '">' + SITE.email + "</a>."
          : "") +
        "</div>";
      return;
    }

    // An absolute endpoint is taken at its word; a failed POST reports itself
    // honestly either way. A RELATIVE endpoint is a claim about this host, and
    // on a files-only host like GitHub Pages that claim is false. So ask.
    // Anything that is not an absolute URL is a claim about THIS host, so it
    // gets checked. A page-relative or root-relative path both qualify.
    var relative = !/^https?:\/\//i.test(endpoint);
    if (relative && !probed) {
      // Paint the waiting state on EVERY render until the probe has finished,
      // not only on the one that started it. Checking only `probed` meant a
      // second render -- the cart draws once, then shop:ready fires -- fell
      // straight through to a live Pay button while the probe was still in
      // flight. The end state corrected itself a moment later, but on a slow
      // connection that leaves a clickable button in front of a customer with
      // nothing behind it, which is the exact failure this check exists to
      // prevent.
      el.innerHTML =
        '<button class="btn" style="width:100%" disabled>Checking payment\u2026</button>' +
        '<div id="pay-result"></div>';
      if (!probing) probe().then(function () { render(); });
      return;
    }
    if (relative && probeFailed) {
      el.innerHTML =
        '<button class="btn" style="width:100%" disabled>Checkout not available here</button>' +
        '<div class="notice" style="margin-bottom:0"><strong>This copy of the site cannot take payment.</strong>' +
        "It is being served by a host that only serves files, so the checkout function is not running. " +
        "The live site can take payment; this one is a preview." +
        (SITE.email
          ? ' To order, write to <a href="mailto:' + SITE.email + '">' + SITE.email + "</a>."
          : "") +
        "</div>";
      return;
    }

    el.innerHTML =
      '<button class="btn primary" style="width:100%" id="pay">Go to payment</button>' +
      '<div id="pay-result"></div>';

    document.getElementById("pay").addEventListener("click", pay);
  }

  /* --- is there actually a server behind this endpoint? --------------------
     One cheap GET, once per page. If it answers, the Pay button goes live. If
     it does not, the cart says why rather than offering a button that fails on
     press -- which is the whole reason this check exists.
     ---------------------------------------------------------------------- */

  var probed = false, probeFailed = false, probing = false;

  function probe() {
    probing = true;
    var get = window.SHOP && window.SHOP.httpGetJson;
    if (!get) {
      // Nothing to ask with. Settle as "assume it is there" and let the POST
      // report its own failure honestly, rather than leaving the button stuck.
      probing = false; probed = true; probeFailed = false;
      return Promise.resolve();
    }

    var done = false;
    return new Promise(function (resolve) {
      var finish = function (failed) {
        if (done) return;
        done = true; probing = false; probed = true; probeFailed = failed; resolve();
      };
      // Never leave the button stuck on "Checking" because a host is slow.
      // Timing out enables it: a slow server is still a server, and the POST
      // reports its own failures honestly.
      setTimeout(function () { finish(false); }, 4000);
      get(endpoint.replace(/\/+$/, "") + "/health").then(
        function () { finish(false); },
        function () { finish(true); }
      );
    });
  }

  function pay() {
    var btn = document.getElementById("pay");
    var out = document.getElementById("pay-result");
    var shop = window.SHOP;
    if (!shop) return;

    var lines = shop.cartLines().lines;
    if (!lines.length) return;

    btn.disabled = true;
    btn.textContent = "Taking you to payment…";
    out.innerHTML = "";

    fetch(endpoint.replace(/\/+$/, "") + "/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Ids and quantities only. See the note at the top of this file.
      body: JSON.stringify({
        items: lines.map(function (l) { return { id: l.product.id, qty: l.qty }; }),
        attempt: attempt,
      }),
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          return { ok: r.ok, status: r.status, data: d };
        });
      })
      .then(function (res) {
        if (res.ok && res.data.url) { location.href = res.data.url; return; }

        // Show the server's reason when it gave one: "shipping is not
        // configured" and "that item is sold out" are both things the customer
        // or the owner can act on. A generic failure helps nobody.
        var msg = res.data && res.data.error
          ? res.data.error
          : "The payment page could not be opened (error " + res.status + ").";
        out.innerHTML = '<div class="notice bad" style="margin-bottom:0"><strong>Checkout did not start.</strong>' +
          msg + " Nothing has been charged." +
          (window.SITE.email
            ? ' If this keeps happening, write to <a href="mailto:' + window.SITE.email + '">' +
              window.SITE.email + "</a>."
            : "") +
          "</div>";
      })
      .catch(function () {
        out.innerHTML = '<div class="notice bad" style="margin-bottom:0"><strong>Could not reach the payment service.</strong>' +
          " Nothing has been charged. Check your connection and try again." +
          (window.SITE.email
            ? ' Or write to <a href="mailto:' + window.SITE.email + '">' + window.SITE.email + "</a>."
            : "") +
          "</div>";
      })
      .then(function () {
        var b = document.getElementById("pay");
        if (b) { b.disabled = false; b.textContent = "Go to payment"; }
      });
  }

  /* --- wiring ------------------------------------------------------------
     Readiness is checked, not just awaited. Relying on the shop:ready event
     alone is a race: if this file finishes loading after store.js has already
     fired it, the listener is registered too late and nothing ever renders --
     no Pay button, no explanation, no error. That is a total, silent failure,
     and it showed up the moment the pages were driven by a test harness that
     loads scripts in a different order from a browser.

     So: render now if the shop is already up, and listen for the event if it
     is not. Either way the button appears exactly once.
     --------------------------------------------------------------------- */

  // The cart redraws itself whenever a quantity changes, which replaces the
  // host element, so the button is rebuilt each time rather than once.
  document.addEventListener("cart:drawn", render);
  if (window.SHOP) render();
  else document.addEventListener("shop:ready", render, { once: true });
})();
