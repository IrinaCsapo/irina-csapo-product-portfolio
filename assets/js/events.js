/* Click events for Umami, read off the markup.

   Umami's own data-umami-event attribute would do most of this, and it is
   not used here for two specific reasons. Its handler calls preventDefault
   on any <a> that is not target="_blank", sends the event, waits for the
   server to answer, and only then follows the link. So Contact in the
   navigation would sit on a network round trip before the page began to
   change. And the copy-email button, whose href is a mailto it deliberately
   does not follow, would open a mail client a moment after the address had
   already gone to the clipboard.

   So the attribute is ours and the handler does one thing: it reports. The
   click itself is untouched, and Umami's request goes out with keepalive
   set, which is what lets it finish even though the page is unloading
   underneath it.

   Capture phase, so the event is still recorded if something further down
   stops propagation before the document hears about it.

   Markup:
     data-ev="cv-download" data-ev-place="nav"
   gives the event a name and one property, place=nav. Any number of
   data-ev-<key> attributes come through as properties. Names are shared
   across the site on purpose: one name per kind of action, with place
   saying where it was, rather than one name per button. Six names that can
   be compared beat twenty that cannot. */
(function () {
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    var el = t.closest('[data-ev]');
    if (!el) return;

    var name = el.getAttribute('data-ev');
    if (!name || !window.umami || typeof umami.track !== 'function') return;

    var props = {}, names = el.getAttributeNames(), m;
    for (var i = 0; i < names.length; i++) {
      m = names[i].match(/^data-ev-(.+)$/);
      if (m) props[m[1]] = el.getAttribute(names[i]);
    }

    /* Reporting must never be the reason a link stops working. */
    try { umami.track(name, props); } catch (err) {}
  }, true);
})();
