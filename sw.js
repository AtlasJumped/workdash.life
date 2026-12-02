/* Network first, cache as a fallback, same-origin GET only. A fresh page always wins when you are online. */
var CACHE = "site-v1";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, copy); }).catch(function () {}); }
    return res;
  }).catch(function () { return caches.match(r, { ignoreSearch: r.mode === "navigate" }).then(function (m) { return m || Response.error(); }); }));
});
