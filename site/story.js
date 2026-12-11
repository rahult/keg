// The homepage's one moving moment: the four floors come up, a change rises
// through Run and Build and stops at Ship, where the visitor is the person who
// approves it. Also: the rail that follows the floors, and the console tabs.
(function () {
  window.kegStory = true;
  var motion = document.documentElement.classList.contains('js-anim');
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, motion ? ms : 0); }); };

  // ---- The stack
  var stack = document.getElementById('stack');
  if (stack) {
    var slabs = {};
    stack.querySelectorAll('.slab').forEach(function (s) { slabs[s.dataset.floor] = s; });
    var list = stack.querySelector('.slabs');
    var agent = stack.querySelector('.stack-agent');
    var said = agent.querySelector('.said');
    var sentence = said.textContent;
    var gate = document.getElementById('gate');
    var shipOut = document.getElementById('ship-out');
    var hostOut = document.getElementById('host-out');
    var done = stack.querySelector('.cap-done');
    var fill = document.createElement('span');
    fill.className = 'pipe-fill';
    fill.setAttribute('aria-hidden', 'true');
    list.appendChild(fill);
    var level = null;

    // The pipe fills from Run's pip up to the pip of the floor the change has reached.
    var pipeTo = function (floor) {
      level = floor;
      var base = slabs.run.querySelector('.pip').getBoundingClientRect();
      var box = list.getBoundingClientRect();
      var x = base.left + base.width / 2 - box.left - 1.5;
      fill.style.left = x + 'px';
      list.style.setProperty('--pipe-x', x + 'px');
      if (!floor) { fill.style.height = '0px'; return; }
      var top = slabs[floor].querySelector('.pip').getBoundingClientRect();
      fill.style.bottom = (box.bottom - (base.top + base.height / 2)) + 'px';
      fill.style.height = Math.max(0, (base.top + base.height / 2) - (top.top + top.height / 2)) + 'px';
    };
    window.addEventListener('resize', function () { pipeTo(level); });

    var type = function (el, text) {
      if (!motion) { el.textContent = text; return Promise.resolve(); }
      el.textContent = '';
      return new Promise(function (resolve) {
        var i = 0;
        (function next() {
          el.textContent = text.slice(0, ++i);
          if (i < text.length) setTimeout(next, 22); else resolve();
        })();
      });
    };
    var show = function (floor, cls) {
      slabs[floor].classList.add(cls || 'lit');
      slabs[floor].querySelector('.slab-out').classList.add('on');
    };

    var reset = function () {
      ['run', 'build', 'ship', 'host'].forEach(function (f) {
        slabs[f].classList.remove('lit', 'waiting');
        slabs[f].querySelector('.slab-out').classList.remove('on');
      });
      agent.classList.remove('on');
      stack.classList.remove('approved');
      gate.classList.remove('ready', 'done');
      gate.textContent = 'Approve';
      shipOut.textContent = 'change set 18 waits for a person';
      hostOut.textContent = 'nothing new yet';
      done.textContent = '';
      pipeTo(null);
    };

    var playing = false;
    var play = async function (first) {
      playing = true;
      if (first) {
        ['run', 'build', 'ship', 'host'].forEach(function (f, i) {
          setTimeout(function () { slabs[f].classList.add('in'); }, motion ? i * 110 : 0);
        });
        await wait(650);
      }
      show('run'); pipeTo('run');
      await wait(700);
      agent.classList.add('on');
      await type(said, sentence);
      await wait(350);
      show('build'); pipeTo('build');
      await wait(1000);
      show('ship', 'waiting'); pipeTo('ship');
      gate.classList.add('ready');
      playing = false;
    };

    gate.addEventListener('click', async function () {
      if (playing) return;
      if (gate.classList.contains('done')) { reset(); await wait(250); play(false); return; }
      playing = true;
      slabs.ship.classList.remove('waiting');
      slabs.ship.classList.add('lit');
      gate.classList.remove('ready');
      await type(shipOut, 'change set 18 approved by you');
      pipeTo('host');
      await wait(500);
      show('host');
      await type(hostOut, 'release 18 runs on local');
      stack.classList.add('approved');
      done.textContent = 'Approved, and it runs. In the real run, change set 18 still waits for its owner.';
      gate.textContent = 'Again';
      gate.classList.add('ready', 'done');
      playing = false;
    });

    // Without motion, the stack is already there; play it straight to the gate.
    if (motion && 'IntersectionObserver' in window) {
      var seen = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { seen.disconnect(); play(true); }
      }, { threshold: 0.3 });
      seen.observe(stack);
    } else {
      document.documentElement.classList.remove('js-anim');
      motion = false;
      play(true);
    }
  }

  // ---- The rail follows the floor in view
  var rail = document.querySelectorAll('[data-rail]');
  if (rail.length && 'IntersectionObserver' in window) {
    var mark = function (id) {
      rail.forEach(function (a) {
        var here = a.dataset.rail === id;
        a.classList.toggle('here', here);
        if (here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    };
    var floors = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) mark(e.target.id); });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('.floor').forEach(function (f) { floors.observe(f); });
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
