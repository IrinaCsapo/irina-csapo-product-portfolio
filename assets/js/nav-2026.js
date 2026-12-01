/* The site nav's mobile panel. Show it, keep aria-expanded honest, and give
   people a way out that is not the button itself. */
(function () {
  "use strict";
  var burger = document.getElementById('nav26Burger');
  var links  = document.getElementById('nav26Links');
  if (!burger || !links) return;

  var mq = window.matchMedia('(max-width: 960px)');

  function setOpen(open) {
    links.hidden = !open;
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }

  function sync() {
    // Above the breakpoint the links are the ordinary row, so the hidden
    // attribute has to come off or they vanish on resize.
    if (mq.matches) setOpen(false);
    else { links.hidden = false; burger.setAttribute('aria-expanded', 'false'); }
  }

  burger.addEventListener('click', function () { setOpen(links.hidden); });
  links.addEventListener('click', function (e) {
    if (e.target.closest('a') && mq.matches) setOpen(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && mq.matches && !links.hidden) { setOpen(false); burger.focus(); }
  });
  mq.addEventListener('change', sync);
  sync();
})();
