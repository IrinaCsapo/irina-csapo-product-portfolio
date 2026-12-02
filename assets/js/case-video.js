/* Case study videos: nothing is fetched until the video is nearly on screen.

   The markup carries real <source> elements, so with JavaScript off the video
   still plays the moment someone presses the control. All this does is start
   it for people who have scrolled to it, and stop it again when they leave.

   preload="none" in the markup means the poster is the only thing that loads
   on page load. Flipping preload to "auto" is what actually starts the
   download, and that only happens on the first intersection.

   Nobody who prefers reduced motion gets an autoplay: the poster holds, and
   the controls are there if they want it. */
(function () {
  var vids = document.querySelectorAll('video.autoplay-in-view');
  if (!vids.length) return;

  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  if (still && still.matches) return;

  if (!('IntersectionObserver' in window)) return;

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var v = e.target;
      if (e.isIntersecting) {
        if (v.preload !== 'auto') v.preload = 'auto';
        v.play().catch(function () {});
      } else if (!v.paused) {
        v.pause();
      }
    });
  }, { rootMargin: '200px 0px', threshold: 0.2 });

  vids.forEach(function (v) { io.observe(v); });
})();
