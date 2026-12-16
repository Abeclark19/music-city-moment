/* gallery.html only. Kept in a file rather than inline so the Content-Security-Policy
   can refuse inline scripts entirely -- see vercel.json. */

// The gallery is plain markup rather than data-driven, so it borrows the
// placeholder generator from store.js instead of carrying its own copy.
(function () {
  function run() {
    var src = window.SHOP.placeholder({ photos: [] }, "add a photo");
    Array.prototype.forEach.call(document.querySelectorAll("img[data-ph]"), function (img) {
      img.src = src;
    });
  }
  // Checked as well as awaited. As an inline script this ran in parse order;
  // as a file it can arrive after store.js has already fired shop:ready, and a
  // listener registered then never runs -- which left the gallery blank the
  // moment it moved out of the HTML.
  if (window.SHOP) run();
  else document.addEventListener("shop:ready", run, { once: true });
})();
