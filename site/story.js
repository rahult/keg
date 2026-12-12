// The homepage's one line from code to a running server. In the opening, a
// change travels it from Run through Build and stops at Ship, where the visitor
// is the person who approves it. Down the page, the same line fills as you
// read, and stops at Ship too until someone approves. Also: the console tabs
// and the captions under each film.
(function () {
  window.kegStory = true;
  var root = document.documentElement;
  var motion = root.classList.contains('js-anim');
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, motion ? ms : 0); }); };
  var FLOORS = ['run', 'build', 'ship', 'host'];
  var gates = Array.prototype.slice.call(document.querySelectorAll('[data-gate]'));
  var approved = false;
  var onApproved = function () {};

  // ---- The line in the opening
  var line = document.getElementById('line');
  var heroGate = line && line.querySelector('[data-gate]');
  var play = function () { return Promise.resolve(); };
  var approve = function () {};
  if (line) {
    var stops = {};
    line.querySelectorAll('.stop').forEach(function (s) { stops[s.dataset.floor] = s; });
    var list = line.querySelector('.stops');
    var brief = line.querySelector('.brief');
    var said = brief.querySelector('.said');
    var sentence = said.textContent;
    var clock = document.getElementById('clock');
    var shipOut = line.querySelector('[data-out="ship"]');
    var hostOut = line.querySelector('[data-out="host"]');
    var done = line.querySelector('.cap-done');

    var pipe = document.createElement('div');
    pipe.className = 'pipe';
    pipe.setAttribute('aria-hidden', 'true');
    var held = document.createElement('span');
    held.className = 'pipe-held';
    var fill = document.createElement('span');
    fill.className = 'pipe-fill';
    pipe.appendChild(held);
    pipe.appendChild(fill);
    list.appendChild(pipe);
    var capsule = document.createElement('span');
    capsule.className = 'capsule';
    capsule.setAttribute('aria-hidden', 'true');
    capsule.textContent = '18';
    list.appendChild(capsule);

    var level = 'run';
    var centre = function (floor) {
      var n = stops[floor].querySelector('.node').getBoundingClientRect();
      var b = list.getBoundingClientRect();
      return { x: n.left + n.width / 2 - b.left, y: n.top + n.height / 2 - b.top };
    };
    // Lay the pipe from Run's node to Host's, across or down, whichever way the stops run.
    var across = true;
    var lay = function () {
      var a = centre('run'), z = centre('host'), s = centre('ship');
      across = Math.abs(z.x - a.x) > Math.abs(z.y - a.y);
      pipe.classList.toggle('h', across);
      pipe.classList.toggle('v', !across);
      if (across) {
        Object.assign(pipe.style, { left: a.x + 'px', top: (a.y - 1.5) + 'px', width: (z.x - a.x) + 'px', height: '3px' });
        Object.assign(held.style, { left: (s.x - a.x) + 'px', width: (z.x - s.x) + 'px', top: '', height: '' });
      } else {
        Object.assign(pipe.style, { left: (a.x - 1.5) + 'px', top: a.y + 'px', width: '3px', height: (z.y - a.y) + 'px' });
        Object.assign(held.style, { top: (s.y - a.y) + 'px', height: (z.y - s.y) + 'px', left: '', width: '' });
      }
      flowTo(level, true);
    };
    var flowTo = function (floor, now) {
      level = floor;
      var a = centre('run'), z = centre('host'), p = centre(floor);
      var f = across ? (p.x - a.x) / (z.x - a.x) : (p.y - a.y) / (z.y - a.y);
      if (now) { fill.style.transition = capsule.style.transition = 'none'; }
      fill.style.transform = across ? 'scale(' + f + ', 1)' : 'scale(1, ' + f + ')';
      capsule.style.transform = 'translate(' + p.x + 'px, ' + p.y + 'px) translate(-50%, -50%)';
      if (now) { void fill.offsetWidth; fill.style.transition = capsule.style.transition = ''; }
    };

    var type = function (el, text) {
      if (!motion) { el.textContent = text; return Promise.resolve(); }
      el.textContent = '';
      return new Promise(function (resolve) {
        var i = 0;
        (function next() {
          el.textContent = text.slice(0, ++i);
          if (i < text.length) setTimeout(next, 20); else resolve();
        })();
      });
    };
    // The agent's 4 minutes 54 seconds, counted in a second and a half.
    var RUN = 294;
    var stamp = function (s) { return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); };
    var count = function (ms) {
      if (!motion) { clock.textContent = stamp(RUN); return; }
      var t0 = performance.now();
      (function tick(t) {
        var k = Math.min(1, (t - t0) / ms);
        clock.textContent = stamp(RUN * (1 - Math.pow(1 - k, 2)));
        if (k < 1) requestAnimationFrame(tick);
      })(t0);
    };
    var show = function (floor, cls) {
      stops[floor].classList.add(cls || 'lit');
      stops[floor].querySelector('.stop-out').classList.add('on');
    };

    var reset = function () {
      FLOORS.forEach(function (f) {
        stops[f].classList.remove('lit', 'waiting');
        stops[f].querySelector('.stop-out').classList.remove('on');
      });
      approved = false;
      root.classList.remove('approved');
      line.classList.remove('held', 'surge');
      brief.classList.remove('on');
      clock.textContent = stamp(0);
      gates.forEach(function (g) { g.classList.remove('ready', 'done'); g.textContent = 'Approve'; });
      shipOut.textContent = 'change set 18 waits for a person';
      hostOut.textContent = 'nothing new yet';
      done.textContent = '';
      flowTo('run', true);
      onApproved();
    };

    var busy = false, queued = false, atGate = false;
    play = async function (first) {
      busy = true;
      if (first) {
        FLOORS.forEach(function (f, i) {
          setTimeout(function () { stops[f].classList.add('in'); }, motion ? i * 110 : 0);
        });
        await wait(600);
      }
      lay();
      capsule.classList.add('on');
      show('run');
      await wait(600);
      brief.classList.add('on');
      clock.textContent = stamp(0);
      await type(said, sentence);
      await wait(250);
      flowTo('build');
      count(1500);
      await wait(1500);
      show('build');
      await wait(500);
      flowTo('ship');
      await wait(900);
      show('ship', 'waiting');
      line.classList.add('held');
      gates.forEach(function (g) { g.classList.add('ready'); });
      atGate = true;
      busy = false;
      if (queued) { queued = false; approve(); }
    };

    approve = async function () {
      if (busy || !atGate) { queued = true; return; }
      if (approved) { atGate = false; reset(); await wait(250); play(false); return; }
      busy = true;
      approved = true;
      root.classList.add('approved');
      line.classList.remove('held');
      stops.ship.classList.remove('waiting');
      stops.ship.classList.add('lit');
      gates.forEach(function (g) { g.classList.remove('ready'); });
      onApproved();
      await type(shipOut, 'change set 18 approved by you');
      line.classList.remove('surge'); void line.offsetWidth; line.classList.add('surge');
      flowTo('host');
      await wait(900);
      show('host');
      await type(hostOut, 'release 18 runs on local');
      done.textContent = 'Approved, and it runs. In the real run, change set 18 still waits for its owner.';
      heroGate.textContent = 'Again';
      heroGate.classList.add('ready', 'done');
      busy = false;
    };
    gates.forEach(function (g) { g.addEventListener('click', function () { approve(); }); });

    window.addEventListener('resize', lay);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(lay);

    // Without motion, the line is already there; play it straight to the gate.
    if (motion && 'IntersectionObserver' in window) {
      clock.textContent = stamp(0);
      var seen = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { seen.disconnect(); play(true); }
      }, { threshold: 0.35 });
      seen.observe(line);
    } else {
      root.classList.remove('js-anim');
      motion = false;
      play(true);
    }
  }

  // ---- The line down the page fills as you read, and holds at Ship.
  var walk = document.getElementById('walk');
  if (walk) {
    var wfill = walk.querySelector('.walk-fill');
    var stations = Array.prototype.slice.call(walk.querySelectorAll('.station'));
    var top = 0, height = 1, at = [], shipAt = 0, last = -1;
    var measure = function () {
      var b = walk.getBoundingClientRect();
      top = b.top + window.scrollY;
      height = Math.max(1, walk.offsetHeight);
      at = stations.map(function (s) {
        var n = s.querySelector('.node').getBoundingClientRect();
        return n.top + n.height / 2 - b.top;
      });
      shipAt = at[stations.findIndex(function (s) { return s.id === 'ship'; })];
      walk.style.setProperty('--held', shipAt + 'px');
      last = -1;
      draw();
    };
    var draw = function () {
      var y = motion ? window.scrollY + window.innerHeight * 0.55 - top : Infinity;
      var f = Math.max(0, Math.min(y, approved ? height : shipAt));
      if (f === last) return;
      last = f;
      wfill.style.transform = 'scaleY(' + (f / height) + ')';
      stations.forEach(function (s, i) {
        var here = at[i] <= f + 1;
        var stop = s.id === 'ship' && here && !approved;
        s.classList.toggle('reached', here && !stop);
        s.classList.toggle('stopped', stop);
      });
      walk.classList.toggle('held', !approved && y > shipAt);
    };
    var queuedDraw = false;
    window.addEventListener('scroll', function () {
      if (queuedDraw) return;
      queuedDraw = true;
      requestAnimationFrame(function () { queuedDraw = false; draw(); });
    }, { passive: true });
    window.addEventListener('resize', measure);
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(walk);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    // When someone approves, what was held runs on, smoothly rather than in a jump.
    onApproved = function () {
      if (motion) {
        wfill.style.transition = 'transform 1.1s cubic-bezier(.65, 0, .35, 1)';
        setTimeout(function () { wfill.style.transition = ''; }, 1150);
      }
      last = -1;
      draw();
    };
    measure();
  }

  // ---- The bar marks the station you are reading.
  var marks = document.querySelectorAll('.bar-floors a');
  if (marks.length && 'IntersectionObserver' in window) {
    var mark = function (id) {
      marks.forEach(function (a) {
        var here = a.getAttribute('href') === '#' + id;
        a.classList.toggle('here', here);
        if (here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    };
    var reading = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) mark(e.target.classList.contains('station') ? e.target.id : null); });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('.station, .open, .cellar, .views, .new, .install').forEach(function (s) { reading.observe(s); });
  }

  // ---- Containers and Builder tabs
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.views-tabs [role="tab"]'));
  // A plate slides under the chosen tab; without script the chosen tab is simply dark.
  var tabBar = document.querySelector('.views-tabs');
  var ind = null;
  if (tabBar) {
    ind = document.createElement('span');
    ind.className = 'tab-ind';
    ind.setAttribute('aria-hidden', 'true');
    tabBar.insertBefore(ind, tabBar.firstChild);
  }
  var slide = function () {
    var tab = tabs.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; })[0];
    if (!ind || !tab) return;
    ind.style.width = tab.offsetWidth + 'px';
    ind.style.transform = 'translateX(' + tab.offsetLeft + 'px)';
    tabBar.classList.add('slides');
  };
  var choose = function (tab) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    slide();
  };
  slide();
  window.addEventListener('resize', slide);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(slide);
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { choose(t); });
    t.addEventListener('keydown', function (e) {
      var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
      if (j === null) return;
      var next = tabs[(j + tabs.length) % tabs.length];
      choose(next); next.focus(); e.preventDefault();
    });
  });
  // ---- Captions under each video, not over it. The track stays, so the
  // player's own captions come back in full screen or if a person turns them on.
  document.querySelectorAll('figure.screen video').forEach(function (v) {
    var track = v.querySelector('track');
    if (!track || !v.textTracks || !v.textTracks.length) return;
    var tt = v.textTracks[0];
    var line = document.createElement('p');
    line.className = 'cue';
    line.setAttribute('aria-hidden', 'true');
    v.insertAdjacentElement('afterend', line);
    v.closest('figure').classList.add('has-cue');
    tt.mode = 'hidden';
    var show = function () {
      var c = tt.activeCues && tt.activeCues[0];
      line.textContent = c ? c.text : '';
      line.classList.toggle('on', !!c);
    };
    tt.addEventListener('cuechange', show);
    v.addEventListener('ended', function () { line.textContent = ''; line.classList.remove('on'); });
    var full = function () {
      var fs = document.fullscreenElement === v || document.webkitFullscreenElement === v;
      tt.mode = fs ? 'showing' : 'hidden';
    };
    document.addEventListener('fullscreenchange', full);
    document.addEventListener('webkitfullscreenchange', full);
    v.addEventListener('webkitbeginfullscreen', function () { tt.mode = 'showing'; });
    v.addEventListener('webkitendfullscreen', function () { tt.mode = 'hidden'; });
  });
})();
