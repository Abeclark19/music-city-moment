/* ============================================================================
   Music City Moment — catalog, cart and rendering.
   ============================================================================
   Loaded after data/site.js. Fetches data/catalog.json, which is the same file
   the checkout Worker reads, so the price on the page and the price charged
   cannot drift apart.

   When the data is wrong, the page SAYS so. A shop that renders an empty grid
   because somebody fumbled a comma is a shop whose owner thinks it is working.
   ========================================================================= */

(function () {
  "use strict";

  var SITE = window.SITE || {};
  var problems = [];
  var placeholders = [];
  function fail(m) { problems.push(m); }

  var CART_KEY = "mcm:cart:v1";
  var catalog = null, products = [], packages = [], byId = {};

  /* --- helpers ------------------------------------------------------------ */

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function $(id) { return document.getElementById(id); }

  // Integer arithmetic the whole way. A shop that rounds differently from its
  // payment provider is a shop with a dispute.
  function money(cents) {
    if (cents === null || cents === undefined) return null;
    if (typeof cents !== "number" || !isFinite(cents) || Math.floor(cents) !== cents) return null;
    var sym = (catalog && catalog.currency_symbol) || "$";
    var neg = cents < 0, abs = Math.abs(cents);
    var whole = Math.floor(abs / 100), frac = abs % 100;
    var s = sym + whole.toLocaleString("en-US") + "." + String(frac).padStart(2, "0");
    return neg ? "-" + s : s;
  }

  function priceText(cents, fallback) {
    var m = money(cents);
    if (m === null || cents === 0) return fallback || "Price on request";
    return m;
  }

  function photoFor(item, label) {
    if (item.photos && item.photos.length && item.photos[0]) return esc(item.photos[0]);
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">' +
      '<rect width="800" height="800" fill="#f4f1ea"/>' +
      '<rect x="150" y="170" width="500" height="380" rx="18" fill="#e7e1d3"/>' +
      '<circle cx="400" cy="330" r="74" fill="#d4af37"/>' +
      '<path d="M210 520 L330 410 L420 480 L530 380 L610 460 L610 520 Z" fill="#cfc6b0"/>' +
      '<text x="400" y="640" font-family="system-ui,sans-serif" font-size="40" font-weight="600" ' +
      'fill="#6b6b6b" text-anchor="middle">PLACEHOLDER</text>' +
      '<text x="400" y="690" font-family="system-ui,sans-serif" font-size="22" ' +
      'fill="#7a7a7a" text-anchor="middle">' + (label || "add a photo") + "</text>" +
      "</svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  /* --- cart storage ---------------------------------------------------------
     localStorage can throw or come back empty (private windows, blocked site
     data), so every access is wrapped and there is a working in-memory
     fallback. A cart that explodes in a private tab is a lost sale.
     ------------------------------------------------------------------------ */

  var memoryCart = null;

  function readCart() {
    if (memoryCart) return memoryCart;
    try {
      var raw = localStorage.getItem(CART_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      memoryCart = memoryCart || {};
      return memoryCart;
    }
  }

  function writeCart(c) {
    try { localStorage.setItem(CART_KEY, JSON.stringify(c)); memoryCart = null; }
    catch (e) { memoryCart = c; }
    paintCount();
    document.dispatchEvent(new CustomEvent("cart:changed"));
  }

  // Lines whose product has since been removed from the catalog are dropped
  // rather than rendered as a blank row with a price attached. Quantities are
  // clamped to what is actually available, and the clamp is reported so the
  // customer is not silently given less than they asked for.
  function cartLines() {
    var c = readCart(), lines = [], adjusted = [];
    Object.keys(c).forEach(function (id) {
      var p = byId[id];
      var want = c[id];
      if (!p) return;
      if (typeof want !== "number" || !isFinite(want) || Math.floor(want) !== want || want < 1) return;

      var max = (Number.isInteger(p.max_per_order) && p.max_per_order > 0) ? p.max_per_order : 10;
      if (p.stock !== null && p.stock !== undefined && Number.isInteger(p.stock)) {
        max = Math.min(max, p.stock);
      }
      var qty = Math.min(want, max);
      if (qty < 1) { adjusted.push(p.name + " is sold out"); return; }
      if (qty !== want) adjusted.push(p.name + " reduced to " + qty);
      lines.push({ product: p, qty: qty, total_cents: p.price_cents * qty });
    });
    return { lines: lines, adjusted: adjusted };
  }

  function cartCount() {
    return cartLines().lines.reduce(function (n, l) { return n + l.qty; }, 0);
  }

  function setQty(id, qty) {
    var c = readCart();
    if (qty <= 0) delete c[id]; else c[id] = qty;
    writeCart(c);
  }

  /* --- catalog validation -------------------------------------------------- */

  function validate() {
    if (!catalog || typeof catalog !== "object") {
      fail("data/catalog.json could not be read. Check it for a missing comma, bracket or quote — JSON is stricter than JavaScript and does not allow a trailing comma.");
      return;
    }
    if (!Array.isArray(catalog.products)) { fail("data/catalog.json has no products list."); catalog.products = []; }
    if (!Array.isArray(catalog.packages)) { catalog.packages = []; }

    var seen = {};
    catalog.products.forEach(function (p, i) {
      var where = p && p.id ? '"' + p.id + '"' : "the product at position " + (i + 1);
      if (!p || typeof p !== "object") { fail("Product " + where + " is not filled in properly."); return; }

      var usable = true;
      if (!p.id) { fail("A product has no id. Every product needs a unique id, used in its link and in the cart."); usable = false; }
      else if (seen[p.id]) { fail("Two products share the id " + where + ". Ids must be unique, or the cart will charge for the wrong thing."); usable = false; }
      else seen[p.id] = true;

      if (!p.name) fail("Product " + where + " has no name.");

      if (typeof p.price_cents !== "number" || !isFinite(p.price_cents) || Math.floor(p.price_cents) !== p.price_cents) {
        fail("Product " + where + " has a price that is not a whole number of cents. $24 is written 2400.");
      } else if (p.price_cents < 0) {
        fail("Product " + where + " has a negative price.");
      } else if (p.price_cents > 0 && p.price_cents < 100) {
        // Dollars typed where cents belong: 24 meant as $24 lands at $0.24.
        fail("Product " + where + " costs " + p.price_cents + " cents, which prints as " +
             money(p.price_cents) + ". Prices are in CENTS — if you meant " + money(p.price_cents * 100) +
             ", write " + (p.price_cents * 100) + ".");
      }

      if (p.stock !== null && p.stock !== undefined &&
          (!Number.isInteger(p.stock) || p.stock < 0)) {
        fail("Product " + where + " has a stock value that is not a whole number. Use null for 'made to order'.");
      }
      if (p.max_per_order !== null && p.max_per_order !== undefined &&
          (!Number.isInteger(p.max_per_order) || p.max_per_order < 1)) {
        fail("Product " + where + " has a max_per_order that is not a whole number of at least 1.");
      }

      if (usable) { products.push(p); byId[p.id] = p; }
    });

    var seenPkg = {};
    catalog.packages.forEach(function (k, i) {
      var where = k && k.id ? '"' + k.id + '"' : "the package at position " + (i + 1);
      if (!k || typeof k !== "object") { fail("Package " + where + " is not filled in properly."); return; }
      if (!k.id) { fail("A package has no id."); return; }
      if (seenPkg[k.id]) { fail("Two packages share the id " + where + "."); return; }
      seenPkg[k.id] = true;
      if (!k.name) fail("Package " + where + " has no name.");
      if (k.from_cents !== null && k.from_cents !== undefined) {
        if (!Number.isInteger(k.from_cents)) {
          fail("Package " + where + " has a from_cents that is not a whole number of cents.");
        } else if (k.from_cents > 0 && k.from_cents < 10000) {
          fail("Package " + where + " starts at " + k.from_cents + " cents, which prints as " +
               money(k.from_cents) + ". Prices are in CENTS — if you meant " + money(k.from_cents * 100) +
               ", write " + (k.from_cents * 100) + ".");
        }
      }
      packages.push(k);
    });

    // Shipping is checked here too, because the customer should learn that
    // checkout is off from the cart page, not from a failed Pay button.
    var sh = catalog.shipping || {};
    if (sh.mode !== null && sh.mode !== undefined &&
        ["pickup", "flat", "free_over"].indexOf(sh.mode) === -1) {
      fail('data/catalog.json has shipping.mode "' + esc(sh.mode) + '", which is not "pickup", "flat" or "free_over".');
    }
  }

  function shippingState() {
    var sh = (catalog && catalog.shipping) || {};
    if (sh.mode === null || sh.mode === undefined) return { configured: false };
    if (sh.mode === "pickup") return { configured: true, pickup: true, cents: 0, label: "Collected at your event" };
    var flat = Number.isInteger(sh.flat_cents) ? sh.flat_cents : null;
    if (flat === null) return { configured: false };
    return { configured: true, cents: flat, label: "Standard shipping",
             free_over: Number.isInteger(sh.free_over_cents) ? sh.free_over_cents : null,
             mode: sh.mode };
  }

  function shippingFor(subtotal) {
    var s = shippingState();
    if (!s.configured) return { known: false };
    if (s.pickup) return { known: true, cents: 0, label: s.label };
    if (s.mode === "free_over" && s.free_over !== null && subtotal >= s.free_over) {
      return { known: true, cents: 0, label: "Free shipping" };
    }
    return { known: true, cents: s.cents, label: s.label };
  }

  /* --- rendering ------------------------------------------------------------- */

  function stockBadge(p) {
    if (p.stock === null || p.stock === undefined) return "";
    if (p.stock === 0) return '<span class="badge out">Sold out</span>';
    if (p.stock <= 3) return '<span class="badge low">Only ' + p.stock + " left</span>";
    return '<span class="badge ok">In stock</span>';
  }

  function productCard(p) {
    var out = p.stock === 0;
    return '<li class="card">' +
      '<a class="thumb" href="product.html?id=' + encodeURIComponent(p.id) + '" tabindex="-1" aria-hidden="true">' +
        '<img src="' + photoFor(p) + '" alt=""></a>' +
      '<div class="body">' +
        '<div class="badges">' + stockBadge(p) + "</div>" +
        '<h3><a href="product.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.name) + "</a></h3>" +
        (p.blurb ? "<p>" + esc(p.blurb) + "</p>" : "") +
        '<div class="foot"><span class="price">' + esc(priceText(p.price_cents)) + "</span>" +
          (out
            ? '<button class="btn small" disabled>Sold out</button>'
            : '<button class="btn small primary" data-add="' + esc(p.id) + '">Add</button>') +
        "</div>" +
      "</div></li>";
  }

  function mountProducts() {
    var el = $("shop-grid");
    if (!el) return;
    el.innerHTML = products.length
      ? products.map(productCard).join("")
      : '<li class="panel" style="grid-column:1/-1">Nothing is listed in <code>data/catalog.json</code> yet.</li>';
    var c = $("shop-count");
    if (c) c.textContent = products.length + (products.length === 1 ? " item" : " items");
  }

  function packageSection(k) {
    var from = k.from_cents === null || k.from_cents === undefined
      ? "Quoted per event" : "From " + money(k.from_cents);
    return '<section class="section" id="' + esc(k.id) + '">' +
      '<div class="split"><div>' +
        '<p class="eyebrow">' + esc((k.event_types || []).join(" \u00b7 ")) + "</p>" +
        '<h2 style="margin-top:0">' + esc(k.name) + "</h2>" +
        (k.headline ? '<p class="lede">' + esc(k.headline) + "</p>" : "") +
        (k.description ? "<p>" + esc(k.description) + "</p>" : "") +
        (k.includes && k.includes.length
          ? '<h3>What is included</h3><ul class="feature-list">' +
            k.includes.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + "</ul>"
          : "") +
        (k.not_included && k.not_included.length
          ? '<h3>Not included</h3><ul class="feature-list minus">' +
            k.not_included.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + "</ul>"
          : "") +
      "</div>" +
      '<aside class="panel">' +
        '<div class="price" style="font-size:1.5rem">' + esc(from) + "</div>" +
        (k.duration_hours ? '<p class="meta" style="margin:6px 0 0">' + esc(k.duration_hours) + " hours on site</p>" : "") +
        '<a class="btn primary" style="width:100%;margin-top:18px" href="book.html?package=' +
          encodeURIComponent(k.id) + '">Check your date</a>' +
      "</aside></div></section>";
  }

  function mountPackages() {
    // Two independent targets: the full list on packages.html and the summary
    // cards on the home page. Each is drawn if present. Returning early when
    // the full list was missing left the home page's Packages section empty --
    // on every page view, since the site launched.
    var el = $("packages");
    if (el) el.innerHTML = packages.map(packageSection).join("");

    var cards = $("package-cards");
    if (cards) {
      cards.innerHTML = packages.map(function (k) {
        var from = k.from_cents === null || k.from_cents === undefined
          ? "Quoted per event" : "From " + money(k.from_cents);
        return '<li class="card"><div class="body">' +
          '<p class="eyebrow">' + esc((k.event_types || []).join(" \u00b7 ")) + "</p>" +
          "<h3>" + esc(k.name) + "</h3>" +
          (k.headline ? "<p>" + esc(k.headline) + "</p>" : "") +
          '<div class="foot"><span class="price">' + esc(from) + "</span>" +
            '<a class="btn small" href="packages.html#' + encodeURIComponent(k.id) + '">Details</a></div>' +
          "</div></li>";
      }).join("");
    }
  }

  function mountProduct() {
    var host = $("product");
    if (!host) return;
    var id = new URLSearchParams(location.search).get("id");
    var p = byId[id];

    if (!p) {
      host.innerHTML = '<div class="panel"><h1 style="margin-top:0">Item not found</h1><p class="lede">' +
        (id ? "There is nothing in the shop with the id " + esc(id) + "." : "No item was named in the link.") +
        '</p><p><a class="btn primary" href="shop.html">See the shop</a></p></div>';
      return;
    }

    document.title = p.name + " — " + (SITE.name || "");
    var out = p.stock === 0;
    host.innerHTML =
      '<div class="split">' +
        '<div><img src="' + photoFor(p) + '" alt="' + esc(p.name) +
          '" style="width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:var(--radius);border:1px solid var(--line)"></div>' +
        "<div>" +
          '<div class="badges" style="margin-bottom:10px">' + stockBadge(p) + "</div>" +
          '<h1 style="margin:0 0 10px;font-size:clamp(1.7rem,4vw,2.4rem)">' + esc(p.name) + "</h1>" +
          '<div class="price" style="font-size:1.6rem">' + esc(priceText(p.price_cents)) + "</div>" +
          (p.description ? "<p>" + esc(p.description) + "</p>" : "") +
          (out
            ? '<button class="btn" style="width:100%;margin-top:18px" disabled>Sold out</button>'
            : '<button class="btn primary" style="width:100%;margin-top:18px" data-add="' + esc(p.id) + '">Add to cart</button>') +
          '<p class="meta" style="margin-top:14px">' +
            (p.max_per_order ? "Limit " + p.max_per_order + " per order. " : "") +
            "Shipping is shown in the cart.</p>" +
        "</div>" +
      "</div>";
  }

  function mountCart() {
    var host = $("cart");
    if (!host) return;

    function draw() {
      var res = cartLines();
      var lines = res.lines;

      if (!lines.length) {
        host.innerHTML = '<div class="panel"><h2 style="margin-top:0">Your cart is empty</h2>' +
          '<p class="lede">Nothing here yet.</p><a class="btn primary" href="shop.html">See the shop</a></div>';
        return;
      }

      var subtotal = lines.reduce(function (n, l) { return n + l.total_cents; }, 0);
      var ship = shippingFor(subtotal);

      host.innerHTML =
        (res.adjusted.length
          ? '<div class="notice"><strong>The cart was adjusted</strong>' + esc(res.adjusted.join("; ")) +
            ". That is what is available, so that is what you would be charged for.</div>"
          : "") +
        '<div class="split"><div><ul class="cart-lines">' +
          lines.map(function (l) {
            return "<li>" +
              '<div class="thumb"><img src="' + photoFor(l.product) + '" alt=""></div>' +
              "<div><strong>" + esc(l.product.name) + "</strong>" +
                '<div class="meta">' + esc(money(l.product.price_cents)) + " each</div>" +
                '<div class="line-foot">' +
                  '<span class="qty">' +
                    '<button type="button" data-dec="' + esc(l.product.id) + '" aria-label="One fewer ' + esc(l.product.name) + '">&minus;</button>' +
                    "<span>" + l.qty + "</span>" +
                    '<button type="button" data-inc="' + esc(l.product.id) + '" aria-label="One more ' + esc(l.product.name) + '">+</button>' +
                  "</span>" +
                  '<strong style="margin-left:auto">' + esc(money(l.total_cents)) + "</strong>" +
                  '<button type="button" class="link-btn" data-del="' + esc(l.product.id) + '">Remove</button>' +
                "</div>" +
              "</div></li>";
          }).join("") +
        "</ul></div>" +
        '<aside class="panel">' +
          '<dl class="totals">' +
            "<div><dt>Subtotal</dt><dd>" + esc(money(subtotal)) + "</dd></div>" +
            "<div><dt>" + (ship.known ? esc(ship.label) : "Shipping") + "</dt><dd>" +
              (ship.known ? (ship.cents === 0 ? "Included" : esc(money(ship.cents)))
                          : '<span class="meta">Worked out at checkout</span>') +
            "</dd></div>" +
            '<div class="grand"><dt>Total</dt><dd>' +
              (ship.known ? esc(money(subtotal + ship.cents)) : esc(money(subtotal)) + "+") +
            "</dd></div>" +
          "</dl>" +
          '<div id="checkout-host"></div>' +
          '<p class="meta" style="margin:14px 0 0">Taxes, if any, are added by the payment page.</p>' +
        "</aside></div>";

      document.dispatchEvent(new CustomEvent("cart:drawn", { detail: { lines: lines, subtotal: subtotal } }));
    }

    draw();
    document.addEventListener("cart:changed", draw);
  }

  function paintCount() {
    var n = catalog ? cartCount() : 0;
    Array.prototype.forEach.call(document.querySelectorAll(".cart-count"), function (el) {
      el.textContent = n;
      el.hidden = n === 0;
    });
  }

  function toast(msg) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }

  function paintChrome() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-site]"), function (el) {
      var key = el.getAttribute("data-site");
      var val = key.split(".").reduce(function (o, k) { return o && o[k]; }, SITE);
      if (!val) { if (el.hasAttribute("data-site-optional")) (el.closest("li") || el).hidden = true; return; }
      if (el.tagName === "A" && key === "email") el.href = "mailto:" + val;
      else if (el.tagName === "A" && key === "phone") el.href = "tel:" + String(val).replace(/[^+\d]/g, "");

      // data-site-neon lets ONE phrase in a data string glow, written as
      // *asterisks* in data/site.js. The value is escaped first and only the
      // markers are turned into markup, so the data file still cannot inject
      // HTML -- the headline stays editable without opening a page.
      if (el.hasAttribute("data-site-neon")) {
        el.innerHTML = esc(val).replace(/\*([^*]+)\*/g, '<span class="neon">$1</span>');
      } else {
        // The same string is also used plainly -- in the footer, in the meta
        // description -- so the markers are stripped rather than shown. Only
        // PAIRED markers are removed, so a stray asterisk in real copy still
        // survives as an asterisk.
        el.textContent = String(val).replace(/\*([^*]+)\*/g, "$1");
      }
    });

    if (SITE.name) document.title = document.title.replace(/\{\{name\}\}/g, SITE.name);
    var md = document.querySelector('meta[name="description"]');
    if (md && SITE.description) {
      md.setAttribute("content", String(SITE.description).replace(/\*([^*]+)\*/g, "$1"));
    }

    Array.prototype.forEach.call(document.querySelectorAll("[data-book]"), function (a) {
      a.href = SITE.booking_url || "book.html";
      if (SITE.booking_url) a.setAttribute("rel", "noopener");
    });

    var y = $("year");
    if (y) y.textContent = new Date().getFullYear();

    var here = location.pathname.split("/").pop() || "index.html";
    Array.prototype.forEach.call(document.querySelectorAll(".nav a"), function (a) {
      if (a.getAttribute("href") === here) a.setAttribute("aria-current", "page");
    });

    function lp(s) { return typeof s === "string" && /placeholder|example\.com|replace th|replace with|replace each/i.test(s); }
    if (lp(SITE.name) || lp(SITE.email) || !SITE.email || lp(SITE.description) || lp(SITE.service_area)) {
      placeholders.push("the business details in data/site.js");
    }
    if (products.some(function (p) { return lp(p.name) || lp(p.description); }) ||
        packages.some(function (k) { return lp(k.name) || lp(k.description); })) {
      placeholders.push("the packages and products in data/catalog.json");
    }
    if (!SITE.checkout || !SITE.checkout.endpoint) {
      placeholders.push("the checkout endpoint in data/site.js (the shop cannot take money yet)");
    }

    var banner = $("placeholder-banner");
    if (banner && placeholders.length) {
      banner.innerHTML = "<strong>This site is not finished.</strong> Still to do: " +
        esc(placeholders.join("; ")) + ".";
      banner.hidden = false;
    }

    var panel = $("data-problems");
    if (panel && problems.length) {
      panel.innerHTML = '<div class="notice"><strong>' + problems.length +
        (problems.length === 1 ? " problem was" : " problems were") + " found in the site data</strong>" +
        '<p class="meta">Customers see this too, so it is worth fixing. Each line names the file and the item.</p><ul><li>' +
        problems.map(esc).join("</li><li>") + "</li></ul></div>";
      panel.hidden = false;
    }
  }

  /* --- events --------------------------------------------------------------- */

  document.addEventListener("click", function (e) {
    var add = e.target.closest("[data-add]");
    if (add) {
      var id = add.getAttribute("data-add");
      var p = byId[id];
      if (!p) return;
      var c = readCart();
      var max = (Number.isInteger(p.max_per_order) && p.max_per_order > 0) ? p.max_per_order : 10;
      if (p.stock !== null && p.stock !== undefined && Number.isInteger(p.stock)) max = Math.min(max, p.stock);
      var next = Math.min((c[id] || 0) + 1, max);
      if (next === (c[id] || 0)) { toast("That is all we have of " + p.name); return; }
      setQty(id, next);
      toast(p.name + " added");
      return;
    }
    var inc = e.target.closest("[data-inc]");
    if (inc) {
      var iid = inc.getAttribute("data-inc"), ip = byId[iid], ic = readCart();
      var imax = (Number.isInteger(ip.max_per_order) && ip.max_per_order > 0) ? ip.max_per_order : 10;
      if (ip.stock !== null && ip.stock !== undefined && Number.isInteger(ip.stock)) imax = Math.min(imax, ip.stock);
      var inext = Math.min((ic[iid] || 0) + 1, imax);
      if (inext === (ic[iid] || 0)) { toast("That is all we have of " + ip.name); return; }
      setQty(iid, inext);
      return;
    }
    var dec = e.target.closest("[data-dec]");
    if (dec) { var did = dec.getAttribute("data-dec"); setQty(did, (readCart()[did] || 0) - 1); return; }
    var del = e.target.closest("[data-del]");
    if (del) { setQty(del.getAttribute("data-del"), 0); }
  });

  /* --- go --------------------------------------------------------------------- */

  function start() {
    // Published BEFORE anything mounts. mountCart() fires cart:drawn, and
    // checkout.js answers that event by looking for window.SHOP -- so handing
    // it over afterwards left the first draw with nothing to read. Everything
    // below is already populated by this point: validate() ran before start().
    window.SHOP = {
      catalog: catalog, products: products, packages: packages,
      problems: problems, money: money, cartLines: cartLines,
      readCart: readCart, setQty: setQty, shippingFor: shippingFor,
      shippingState: shippingState, byId: byId, httpGetJson: httpGetJson,
      // Exposed so the gallery page can fill its own placeholders from the
      // same generator the product cards use, rather than carrying a second
      // copy of the same SVG that drifts out of step.
      placeholder: photoFor,
    };

    mountProducts();
    mountPackages();
    mountProduct();
    mountCart();
    paintCount();
    paintChrome();

    document.dispatchEvent(new CustomEvent("shop:ready"));
  }

  /* --- loading the catalog ---------------------------------------------
     Wrapped so that NOTHING here can throw past the handler. The failure this
     guards against is specific and was found in testing: if fetch is missing
     or throws synchronously, the error lands outside the promise chain, the
     catch never runs, start() never runs, and the page sits there blank with
     no message at all -- which is precisely the silent failure the rest of
     this file exists to prevent. The XHR path is the fallback, and it is also
     what lets the site be driven by a test harness.
     -------------------------------------------------------------------- */

  // One GET, one transport decision, used for the catalog and for anything else
  // the site needs to ask the server. checkout.js borrows this rather than
  // repeating the fetch-or-XHR choice, because an endpoint that is checked
  // with a different transport from the one that loaded the catalog is an
  // endpoint that can disagree with itself about whether the server is there.
  function httpGetJson(url) {
    return new Promise(function (resolve, reject) {
      if (typeof fetch === "function") {
        try {
          fetch(url, { cache: "no-cache" })
            .then(function (r) {
              if (!r.ok) throw new Error("status " + r.status);
              return r.json();
            })
            .then(resolve, reject);
          return;
        } catch (e) { /* fall through to XHR */ }
      }
      try {
        var x = new XMLHttpRequest();
        x.open("GET", url, true);
        x.onload = function () {
          if (x.status >= 200 && x.status < 300) {
            try { resolve(JSON.parse(x.responseText)); }
            catch (e) { reject(new Error("the response is not valid JSON")); }
          } else { reject(new Error("status " + x.status)); }
        };
        x.onerror = function () { reject(new Error("network error")); };
        x.send();
      } catch (e) {
        reject(new Error("this browser could not make the request"));
      }
    });
  }

  function loadCatalog() { return httpGetJson("data/catalog.json"); }

  function onCatalogFailed(err) {
    // With no prices there is nothing to sell, and a blank shop reads as a
    // closed business rather than a broken file. So it says which file.
    fail("data/catalog.json could not be loaded (" + (err && err.message ? err.message : "unknown error") +
         "). If you opened this page as a file:// link, that is why — browsers block it. " +
         "Run a local server instead; see README.md.");
    catalog = { currency_symbol: "$", products: [], packages: [], shipping: {} };
  }

  function boot() {
    loadCatalog()
      .then(function (d) { catalog = d; validate(); }, onCatalogFailed)
      .then(start, function (e) {
        // Even a failure inside start() must leave a page that explains itself.
        onCatalogFailed(e);
        try { start(); } catch (_) { /* nothing further can be done */ }
      });
  }

  try { boot(); }
  catch (e) { onCatalogFailed(e); start(); }
})();
