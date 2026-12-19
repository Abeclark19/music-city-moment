/* ============================================================================
   The booking enquiry form.
   ============================================================================
   Loaded only on book.html, after store.js.

   GitHub Pages serves files and runs no code, so a form has nowhere to POST.
   Rather than show a form that looks submitted and quietly dropped the
   message, this composes an email with every field filled in and hands it to
   the visitor's own mail app — and says so above the button.

   For a bookings business that is not a compromise worth hiding: an enquiry
   that reaches you beats a slick form that loses one.
   ========================================================================= */

(function () {
  "use strict";

  function init() {
    var SITE = window.SITE || {};
    var form = document.getElementById("enquiry");
    if (!form) return;

    var packages = (window.SHOP && window.SHOP.packages) || [];
    var sel = document.getElementById("f_package");
    if (sel) {
      var pre = new URLSearchParams(location.search).get("package");
      sel.innerHTML = '<option value="">Not sure yet</option>' +
        packages.map(function (k) {
          return '<option value="' + k.id + '"' + (k.id === pre ? " selected" : "") + ">" +
            String(k.name).replace(/</g, "&lt;") + "</option>";
        }).join("");
    }

    // A date in the past is almost always a typo, and letting it through means
    // an enquiry nobody can act on. The constraint is set from today's date
    // rather than hardcoded, so it does not expire.
    var date = document.getElementById("f_date");
    if (date) date.min = new Date().toISOString().slice(0, 10);

    var mode = (SITE.enquiries && SITE.enquiries.mode) || "mailto";
    var endpoint = (SITE.enquiries && SITE.enquiries.endpoint) || "";
    var note = document.getElementById("enquiry-note");
    var out = document.getElementById("enquiry-result");

    if (mode === "endpoint" && !endpoint) mode = "mailto";

    // The endpoint is used only once it says it is connected. The GitHub Pages
    // copy has no /api at all, and a cockpit not yet set up answers
    // configured:false. Either way the form falls back to the email handoff
    // up front, instead of failing when the visitor presses send.
    if (mode === "endpoint") {
      var get = window.SHOP && window.SHOP.httpGetJson;
      var sub = form.querySelector('button[type="submit"]');
      if (sub) sub.disabled = true;
      (get ? get(endpoint) : Promise.reject(new Error("no fetch"))).then(function (d) {
        if (sub) sub.disabled = false;
        start(d && d.configured ? "endpoint" : "mailto");
      }, function () {
        if (sub) sub.disabled = false;
        start("mailto");
      });
    } else {
      start(mode);
    }

    function start(mode) {
      if (mode === "mailto" && !SITE.email) {
        if (note) {
          note.innerHTML = '<div class="notice"><strong>This form cannot send yet.</strong>' +
            " Set an email address in <code>data/site.js</code> first.</div>";
        }
        Array.prototype.forEach.call(form.querySelectorAll("button,input,select,textarea"), function (el) {
          el.disabled = true;
        });
        return;
      }

      if (note) {
        note.textContent = mode === "mailto"
          ? "This opens your own email app with the details filled in. Nothing is sent until you press send there."
          : "This sends your enquiry straight to us.";
      }

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var d = new FormData(form);
        var pid = d.get("package");
        var pname = pid ? (packages.filter(function (k) { return k.id === pid; })[0] || {}).name : "";

        var lines = [
          "Name: " + (d.get("name") || ""),
          "Email: " + (d.get("email") || ""),
          "Phone: " + (d.get("phone") || ""),
          "Event date: " + (d.get("date") || "not given"),
          "Event type: " + (d.get("type") || "not given"),
          "Venue or area: " + (d.get("venue") || "not given"),
          "Guests: " + (d.get("guests") || "not given"),
          "Package: " + (pname || "not sure yet"),
          "",
          String(d.get("message") || ""),
        ];

        if (mode === "mailto") {
          var subject = "Event enquiry" + (d.get("date") ? " — " + d.get("date") : "");
          location.href = "mailto:" + SITE.email +
            "?subject=" + encodeURIComponent(subject) +
            "&body=" + encodeURIComponent(lines.join("\n"));
          if (out) {
            out.innerHTML = '<div class="notice good"><strong>Your email app should have opened.</strong>' +
              " If nothing happened, write to <a href=\"mailto:" + SITE.email + '">' + SITE.email +
              "</a> with your date.</div>";
            out.hidden = false;
          }
          return;
        }

        var btn = form.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }

        fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: d.get("name"), email: d.get("email"), phone: d.get("phone"),
            date: d.get("date"), type: d.get("type"), venue: d.get("venue"),
            guests: d.get("guests"), package_id: pid || null, message: d.get("message"),
          website: d.get("website") || "",
          }),
        }).then(function (r) {
          if (!r.ok) throw new Error("status " + r.status);
          form.reset();
          if (out) {
            out.innerHTML = '<div class="notice good"><strong>Enquiry sent.</strong>' +
              " We will come back to you about that date.</div>";
            out.hidden = false;
          }
        }).catch(function () {
          // Never claim a send that did not happen.
          if (out) {
            out.innerHTML = '<div class="notice bad"><strong>That did not send.</strong>' +
              " Please write to <a href=\"mailto:" + SITE.email + '">' + SITE.email +
              "</a> so your enquiry is not lost.</div>";
            out.hidden = false;
          }
        }).then(function () {
          if (btn) { btn.disabled = false; btn.textContent = "Send enquiry"; }
        });
      });
    }
  }

  // Readiness is checked, not just awaited -- see the note in checkout.js.
  // If store.js has already finished, the event has been and gone, and a
  // listener registered now would never fire, leaving a form that does
  // nothing at all.
  if (window.SHOP) init();
  else document.addEventListener("shop:ready", init, { once: true });
})();
