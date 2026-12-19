/* Vercel Web Analytics: cookieless, and served from this site, so the CSP
   ('self') already allows both the script and the beacons it sends.

   Loaded only where Vercel serves the site. On the GitHub Pages mirror and on
   a local server /_vercel/ does not exist, and requesting it anyway would put
   a script error in the console of every page. */
(function () {
  var h = location.hostname;
  if (/\.github\.io$/.test(h) || h === "localhost" || h === "127.0.0.1" || h === "") return;
  var s = document.createElement("script");
  s.defer = true;
  s.src = "/_vercel/insights/script.js";
  document.head.appendChild(s);
})();
