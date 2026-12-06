// Reveals each part of the homepage once, as it comes into view (Juice's own
// motion), and the inspector tabs in the picture of the app.
(function () {
  // story.js has run: the head's fallback leaves the reveals to it.
  window.kegStory = true;

  // Scroll-triggered reveals
  var targets = document.querySelectorAll('.film-frame, .step-card, .app-cards, .product-panel');
  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          if (entry.target.classList.contains('step-card')) {
            var cards = Array.prototype.slice.call(document.querySelectorAll('.step-card'));
            var idx = cards.indexOf(entry.target);
            var delay = (idx % 2 === 1) ? 120 : 0;
            setTimeout(function () {
              entry.target.classList.add('is-visible');
            }, delay);
          } else {
            entry.target.classList.add('is-visible');
          }
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });

    targets.forEach(function (el) {
      observer.observe(el);
    });
  } else {
    targets.forEach(function (el) {
      el.classList.add('is-visible');
    });
  }


  // Inspector tabs interaction
  var tabs = document.querySelectorAll('.inspector-tab');
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (t) {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
    });
  });
})();
