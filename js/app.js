(function () {
  'use strict';
  var F = window.Feed, P = window.Pieces, $ = function (id) { return document.getElementById(id); };
  var calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 860px)');
  var stage = $('stage'), sheet = $('sheet'), post = $('post'), marks = $('marks'), rows = $('rows'), scroll = $('scroll'), tape = $('tape'), svg = $('threads'), pill = $('pill'), note = $('note'), ask = $('ask');

  // One source: the rows as last read, and the number of the chosen draw. Nothing else remembers a row. The table, the
  // ticks, the picture, the labels, the copied text and the saved image all look it up again each time.
  var draws = F.parseFeed(window.SAVED_COPY), chosen = '', touched = false;
  function pick() { return byId(chosen); }
  // What the visitor has decided lives here and nowhere in the page's buttons, so nothing that redraws can change it:
  //   answers: for a number typed by hand, 'no', or the piece they agreed it is
  //   about:   for a post, the draw its words were written for; null while the page is still asking
  // A post ({ text, pieces, ids }) carries `post`, its number, or `sample` when it is the page's own and untouched.
  var answers = new Map(), about = {}, posts = 0;
  function newPost(draw) { about[++posts] = draw; return posts; }
  function answer(t, a) { answers.set(P.key(ed.doc(), t), a); }
  function wanted(m) { var a = answers.get(P.key(ed.doc(), m.t)); return a === undefined || (a !== 'no' && a !== nameOf(m.p)) ? !m.lone : a !== 'no'; }
  function refused(m) { return answers.get(P.key(ed.doc(), m.t)) === 'no'; }
  function nameOf(p) { return p.f + '/' + (p.k || 0); }
  var items = []; // the pieces on the page: { el, p: which piece, v: what the feed says now, tape }

  /* ---------- one clock for everything that moves, so Pause really pauses ---------- */
  var run = 0, paused = false, busy = false;
  function animate(ms, step) {
    var me = run;
    return new Promise(function (done, stop) {
      if (calm.matches || ms <= 0) { step(1); return done(); }
      var t = 0, last = performance.now();
      (function frame(now) {
        if (me !== run) return stop('replaced');
        if (!paused) t += Math.min(50, now - last);
        last = now;
        step(Math.min(1, t / ms));
        if (t >= ms) done(); else requestAnimationFrame(frame);
      })(last);
    });
  }
  function rest(ms) { return calm.matches ? Promise.resolve() : animate(ms, function () {}); }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function setBusy(on) { busy = on; stage.classList.toggle('busy', on); }

  /* ---------- the ledger ---------- */
  function kindsNow() {
    var seen = {}, newest = Date.parse(draws[0].date);
    draws.forEach(function (d) { if (newest - Date.parse(d.date) < 400 * 864e5) (seen[d.kind] = seen[d.kind] || []).push(d); });
    return Object.keys(seen).sort(function (a, b) { return seen[b].length - seen[a].length || (a < b ? -1 : 1); }).map(function (k) { return seen[k][0]; });
  }
  function paintKinds() {
    $('kinds').replaceChildren.apply($('kinds'), kindsNow().map(function (d) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = d.short; b.dataset.kind = d.kind; b.style.setProperty('--c', d.color);
      b.onclick = function () {
        var newest = draws.find(function (x) { return x.kind === d.kind; });
        if (asking()) paintLedger(newest, true); else choose(newest.id); // while asking which draw, a kind only turns the page
      };
      return b;
    }));
  }
  var painted = '';
  function paintLedger(draw, browsing) {
    document.documentElement.style.setProperty('--kind', draw.color);
    Array.prototype.forEach.call($('kinds').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.kind === draw.kind)); });
    if (painted !== draw.kind) {
      painted = draw.kind;
      rows.replaceChildren.apply(rows, draws.filter(function (d) { return d.kind === draw.kind; }).map(function (d) {
        var tr = document.createElement('tr'); tr.dataset.id = d.id;
        [['id', d.id], ['date', ''], ['size', F.commas(d.size)], ['crs', String(d.crs)]].forEach(function (c) {
          var td = document.createElement('td'), s = document.createElement('span');
          s.dataset.cell = c[0]; s.textContent = c[1];
          if (c[0] === 'date') { // full month where there is room
            [['wide', F.sayDate(d.date)], ['slim', F.sayDate(d.date, 'short') + ', ' + d.date.slice(0, 4)]].forEach(function (t) { var u = document.createElement('span'); u.className = t[0]; u.textContent = t[1]; s.append(u); });
          }
          if (c[0] === 'id') {
            var b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1;
            b.setAttribute('aria-label', 'Use draw ' + d.id + ', ' + F.sayDate(d.date)); b.appendChild(s); td.appendChild(b);
          } else td.appendChild(s);
          tr.appendChild(td);
        });
        return tr;
      }));
    }
    Array.prototype.forEach.call(rows.children, function (tr) {
      var on = !browsing && tr.dataset.id === pick().id, b = tr.querySelector('button');
      tr.classList.toggle('on', on); b.tabIndex = on || (browsing && tr === rows.firstChild) ? 0 : -1;
      if (on) { b.setAttribute('aria-current', 'true');
        var head = scroll.querySelector('th').offsetHeight, top = tr.offsetTop - head;
        if (top < scroll.scrollTop || top + tr.offsetHeight * 2 > scroll.scrollTop + scroll.clientHeight - head) scroll.scrollTop = Math.max(0, top - tr.offsetHeight);
      } else b.removeAttribute('aria-current');
    });
  }
  rows.addEventListener('click', function (e) { var tr = e.target.closest('tr'); if (tr) choose(tr.dataset.id); });
  rows.addEventListener('keydown', function (e) {
    var tr = e.target.closest('tr'), to = e.key === 'ArrowDown' ? tr.nextElementSibling : e.key === 'ArrowUp' ? tr.previousElementSibling : null;
    if (to) { e.preventDefault(); choose(to.dataset.id); to.querySelector('button').focus({ preventScroll: true }); }
  });
  function byId(id) { return draws.find(function (d) { return d.id === id; }); }

  /* ---------- the pieces in the post ---------- */
  function fill(els) { // the only place a piece gets its words, and they come from the feed
    var d = ed ? ed.doc() : null; if (!d) return;
    var said = P.show(draws, pick(), d);
    items = els.map(function (el, i) {
      var p = d.pieces[i], v = said.values[i], wait = el.classList.contains('wait');
      var text = v ? v.text : p.f === 'tie' ? 'no tie-break' : 'no earlier draw', cut = text.lastIndexOf(' ') + 1, end = document.createElement('span'); // the tick keeps to the last word
      end.className = 'end'; end.textContent = text.slice(cut); el.replaceChildren(text.slice(0, cut), end);
      el.className = 'piece' + (v ? '' : ' none') + (wait ? ' wait' : '') + (text.length < 19 ? ' whole' : '');
      el.setAttribute('aria-label', v ? v.text + ', ' + P.label(draws, pick(), p) + ', tied to the feed' : 'Nothing in the feed for ' + P.NAMES[p.f]);
      return { el: el, i: i, p: p, tape: null, get v() { return P.value(draws, pick(), p); } };
    });
  }
  var ed = window.Editor(post, {
    fill: fill, touched: function () { stopFilm(); },
    say: function (part) { return P.show(draws, pick(), part).text; },
    mark: function (next, old) { // any edit makes it the visitor's own, written about the draw on screen
      if (!next.sample && !next.post) next.post = old.sample || !old.text.trim() ? newPost(chosen) : old.post;
      return next;
    },
    changed: function (kind) {
      if (kind === 'paste') { var d = ed.doc(); if (!d.pieces.length && d.text.trim() && !pasted.had) d.post = newPost(null); }
      panel = ''; closeNote(); refresh();
    }
  });
  var pasted = { had: false }; // was there anything in the post before this paste?
  post.addEventListener('paste', function () { pasted.had = /\S/.test(ed.doc().text) && !(ed.where()[0] === 0 && ed.where()[1] === ed.doc().text.length); }, true);
  function mine() { return !ed.doc().sample; }
  function asking() { return mine() && about[ed.doc().post] === null; }

  function target(x) { // the thing in the feed this piece is tied to
    if (!x.v) return null; if (x.tape) return x.tape.querySelector('b');
    var tr = rows.querySelector('tr[data-id="' + x.v.row.id + '"]'); return tr && tr.querySelector('[data-cell="' + ({ kind: 'id', tie: 'id' }[x.p.f] || x.p.f) + '"]');
  }

  /* ---------- the tape: what was worked out, and how ---------- */
  function sum(v) {
    return v.text.indexOf('day') > 0 ? [F.sayDate(v.base.date, 'short') + ' to ' + F.sayDate(v.row.date, 'short'), v.text] : [v.row.crs + ' − ' + v.base.crs, v.n ? Math.abs(v.n) + (v.n < 0 ? ' down' : ' up') : 'no change'];
  }
  function paintTape(waiting) {
    var seen = {}, lines = [];
    items.forEach(function (x) {
      x.tape = null; if (!x.v || !x.v.base) return;
      var key = x.p.f + (x.p.k || 0); if (seen[key]) { x.tape = seen[key]; return; }
      var s = sum(x.v), li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
      a.textContent = s[0]; b.textContent = s[1]; li.append(a, b); if (waiting) li.classList.add('wait'); if (!lines.length) li.classList.add('show');
      seen[key] = x.tape = li; lines.push(li);
    });
    tape.replaceChildren.apply(tape, lines); tape.hidden = !lines.length;
  }

  /* ---------- threads ---------- */
  function box(el) { var a = el.getBoundingClientRect(), b = stage.getBoundingClientRect(); return { l: a.left - b.left, r: a.right - b.left, t: a.top - b.top, b: a.bottom - b.top }; }
  function visible(el) { // a ledger row can be scrolled out of its window
    if (sheet.contains(el)) return inView(el);
    if (!scroll.contains(el)) return el.offsetParent !== null;
    var a = el.getBoundingClientRect(), b = scroll.getBoundingClientRect(), head = scroll.querySelector('th').offsetHeight;
    return a.top >= b.top + head - 6 && a.bottom <= b.bottom + 6;
  }
  function route(x, el, i) { // from the feed to the post
    var line = x.el.getClientRects(), n = box(x.el), s = stage.getBoundingClientRect(), e = box(el);
    if (line.length) { var z = line[0]; n = { l: z.left - s.left, r: z.right - s.left, t: z.top - s.top, b: z.bottom - s.top }; }
    if (narrow.matches) { var a = (e.l + e.r) / 2, b = (n.l + n.r) / 2, h = Math.max(24, (n.t - e.b) / 2); return 'M' + a + ',' + e.b + ' C' + a + ',' + (e.b + h) + ' ' + b + ',' + (n.t - h) + ' ' + b + ',' + n.t; }
    var edge = box(document.querySelector('.phone')).r, shelf = box(tape.contains(el) ? tape : scroll).l, y1 = e.b + 1, y2 = n.b - 1, w = (shelf - edge) * .6;
    return 'M' + e.r + ',' + y1 + ' H' + shelf + ' C' + (shelf - w) + ',' + y1 + ' ' + (edge + w) + ',' + y2 + ' ' + edge + ',' + y2 + ' H' + n.r;
  }
  function thread(x, i) {
    var el = target(x); if (!x.el || !el || !visible(el) || !visible(x.el)) return null;
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'), d = route(x, el, i); p.setAttribute('d', d); svg.appendChild(p);
    if (!narrow.matches && el.closest('tr.on')) { // the selected row is filled in, so the last stretch is drawn light
      var q = p.cloneNode(); q.setAttribute('d', d.split(' C')[0]); q.classList.add('in'); svg.appendChild(q); p.lit = q;
    }
    return p;
  }
  function tied() { // one thread per cell: a post that says 519 three times still needs one line
    var seen = [];
    return items.filter(function (x) {
      if (!x.v || x.el.classList.contains('wait') || x.p.f === 'kind') return false;
      var t = target(x); if (!t || seen.indexOf(t) >= 0) return false; seen.push(t); return true;
    });
  }
  function paintThreads(strong) {
    svg.replaceChildren(); 
    tied().forEach(function (x, i) { if (x !== strong) thread(x, i); });
    if (strong) { var p = thread(strong, 0); if (p) { p.classList.add('on'); if (p.lit) p.lit.classList.add('on'); } }
  }
  function heat(el) {
    stage.querySelectorAll('.hot').forEach(function (h) { h.classList.remove('hot'); });
    if (!el) return;
    var li = el.closest('.tape li');
    if (li) { li.classList.add('hot'); Array.prototype.forEach.call(tape.children, function (c) { c.classList.toggle('show', c === li); }); } else el.classList.add('hot');
  }

  /* ---------- the picture: always one draw's, with blanks for what hasn't landed yet ---------- */
  var pic = $('pic'), FULL = { size: true, crs: true }, shown = FULL;
  function paintPic(v) {
    var w = Math.round(pic.clientWidth * Math.min(2, devicePixelRatio || 1)) || 680, h = Math.round(w * 1.25);
    if (pic.width !== w) { pic.width = w; pic.height = h; }
    window.Picture.draw(pic.getContext('2d'), w / 1080, F.back(draws, pick(), 5), v || FULL);
    pic.setAttribute('aria-label', window.Picture.describe(F.back(draws, pick(), 5)));
  }
  function settlePic() { shown = FULL; paintPic(); }
  function bloom(ms) { var n = pick().size; return animate(ms, function (t) { var e = 1 - Math.pow(1 - t, 3); paintPic({ size: true, crs: shown.crs, dots: n * e, spin: (1 - e) * .5 }); }); }

  /* ---------- tie the pieces, one at a time ---------- */
  function refresh() { // everything that follows from the post and the chosen draw, at rest
    run++; paused = false; setBusy(false); tape.style.transform = ''; pill.style.opacity = 0;
    items.forEach(function (x) { x.el.classList.remove('wait'); });
    fill(ed.els()); paintTape(); heat(null); settlePic(); paintThreads(); paintMarks(); controls();
  }
  function move(id, pace) { // another draw: every piece is emptied, then refilled from its row
    run++; paused = false; chosen = id; panel = ''; closeNote(); paintLedger(pick()); fill(ed.els());
    if (calm.matches) { refresh(); return Promise.resolve(); }
    tape.style.transform = ''; pill.style.opacity = 0; svg.replaceChildren(); heat(null); setBusy(true);
    items.forEach(function (x) { if (x.v) x.el.classList.add('wait'); });
    paintTape(true); shown = { size: false, crs: false }; paintPic({ dots: 0 }); paintMarks(); controls();
    var todo = []; // a long post is tied where you can see it; the rest is simply tied
    items.forEach(function (x) { if (!x.v) return; if (todo.length < 26 && inView(x.el)) todo.push(x); else land(x); });
    var beat = Math.min(pace, (film ? 5200 : 3400) / Math.max(1, todo.length));
    return todo.reduce(function (p, x) {
      return p.then(function () { return tie(x, x.p.k || x.p.f === 'kind' ? beat * .6 : beat); }).then(function () {
        if (x.p.k) return;
        if (x.p.f === 'size' && !shown.size) { shown = { size: true, crs: shown.crs }; return bloom(Math.max(500, beat * 1.3)); }
        if (x.p.f === 'crs' && !shown.crs) { shown = { size: shown.size, crs: true }; paintPic(shown.size ? shown : { crs: true, dots: 0 }); }
      });
    }, rest(180)).then(refresh);
  }
  function land(x) { if (x.tape) x.tape.classList.remove('wait'); x.el.classList.remove('wait'); }
  function inView(el) { // inside the post's own scrolling window
    if (post.scrollHeight <= post.clientHeight + 2) return true;
    var a = el.getBoundingClientRect(), b = post.getBoundingClientRect(); return a.top >= b.top - 2 && a.bottom <= b.bottom + 2;
  }
  function tie(x, ms) {
    var el = target(x), print = x.tape && x.tape.classList.contains('wait');
    if (print) { x.tape.classList.remove('wait'); heat(el); }
    if (print && !narrow.matches) { // the paper feeds out one line before the thread leaves it
      var drop = x.tape.offsetHeight;
      return animate(200, function (t) { tape.style.transform = t < 1 ? 'translateY(' + (-drop * (1 - ease(t))) + 'px)' : ''; if (t === 1) paintThreads(); }).then(function () { return pull(x, el, ms); });
    }
    return pull(x, el, ms);
  }
  function pull(x, el, ms) { // the number travels from its row, along the thread, into the post
    heat(el); paintThreads(); var p = el && thread(x, 0), len = 0;
    if (p) { p.classList.add('on'); if (p.lit) p.lit.classList.add('on'); len = p.getTotalLength(); p.style.strokeDasharray = len; pill.textContent = x.v.text; }
    var half = p ? pill.offsetWidth / 2 : 0, tall = p ? pill.offsetHeight : 0;
    return animate(p ? ms * .72 : ms * .2, function (t) {
      if (!p) return; var e = ease(t), at = p.getPointAtLength(len * e); p.style.strokeDashoffset = len * (1 - e);
      pill.style.opacity = t > .04 && t < .97 ? 1 : 0; pill.style.transform = 'translate(' + (at.x - half) + 'px,' + (at.y - tall) + 'px)';
    }).then(function () { pill.style.opacity = 0; land(x); x.el.classList.add('land'); return rest(ms * .28); });
  }
  function tieIn(fresh, then) { // pieces that were just dropped in or tied: only those travel
    fresh = items.filter(function (x) { return fresh.indexOf(x.p) >= 0 && x.v && inView(x.el); }).slice(0, 12);
    if (calm.matches || !fresh.length) return then && then();
    run++; setBusy(true); fresh.forEach(function (x) { x.el.classList.add('wait'); });
    fresh.reduce(function (p, x) { return p.then(function () { return pull(x, target(x), fresh.length > 1 ? 130 : 520); }); }, Promise.resolve()).then(function () { refresh(); if (then) then(); }, function () {});
  }

  /* ---------- numbers typed by hand: underlined, never ticked ---------- */
  function paintMarks() {
    marks.replaceChildren(); if (busy) return; var base = marks.getBoundingClientRect(), d = ed.doc(), high = post.clientHeight;
    P.typed(d.text).forEach(function (t) {
      Array.prototype.forEach.call(ed.range(t.start, t.end).getClientRects(), function (r) {
        if (r.width < 2 || r.bottom < base.top || r.top > base.top + high) return; var i = document.createElement('i');
        i.style.cssText = 'left:' + (r.left - base.left) + 'px;top:' + (r.bottom - base.top - 3) + 'px;width:' + r.width + 'px'; marks.append(i);
      });
    });
  }

  /* ---------- the note: where a piece comes from, or which pieces a typed number could be ---------- */
  var justOpened = false;
  function openNote(rect, fillIn) {
    note.replaceChildren(); fillIn(note); note.hidden = false; justOpened = true; setTimeout(function () { justOpened = false; }, 0);
    var b = stage.getBoundingClientRect(), w = note.offsetWidth;
    note.style.left = Math.max(12, Math.min(stage.clientWidth - w - 12, rect.left - b.left - 8)) + 'px'; note.style.top = rect.bottom - b.top + 9 + 'px';
  }
  function closeNote() { post.querySelectorAll('.on').forEach(function (e) { e.classList.remove('on'); }); note.hidden = true; note.classList.remove('asks'); if (!busy) { heat(null); paintThreads(); } }
  function add(to, tag, text, press) { var e = document.createElement(tag); e.textContent = text; if (tag === 'button') { e.type = 'button'; e.onclick = press; } to.append(e); return e; }
  function why(x) {
    if (!x.v) return x.p.f === 'tie' ? 'The feed has no tie-break for this draw.' : 'The feed has no earlier ' + pick().short + ' draw to read this from.';
    var d = x.v.row, b = x.v.base;
    if (x.p.f === 'kind') return 'The feed calls it “' + d.feedName + '”.';
    if (b) return sum(x.v)[0] + ': ' + x.v.text + ', from draw ' + b.id + ' to draw ' + d.id + '.' + (b.version !== d.version ? ' The category changed version in between.' : '');
    return P.NAMES[x.p.f].charAt(0).toUpperCase() + P.NAMES[x.p.f].slice(1) + ' of draw ' + d.id + ', ' + F.sayDate(d.date) + '.';
  }
  function point(x, stay) {
    if (busy) return; closeNote(); x.el.classList.add('on'); heat(target(x)); paintThreads(x);
    openNote(x.el.getClientRects()[0], function (n) {
      add(n, 'p', why(x));
      if (stay) add(n, 'button', 'Take it out', function () { var at = place(x.i); if (at >= 0) ed.edit(at, at + 1, P.build([]), 'delete'); });
    });
    note.classList.toggle('asks', !!stay);
  }
  function place(i) { var t = ed.doc().text; for (var at = t.indexOf(P.HOLE); at >= 0 && i > 0; i--) at = t.indexOf(P.HOLE, at + 1); return at; } // -1 if there is no such piece

  /* ---------- tying typed numbers: the plain ones together, then the unclear ones one at a time ---------- */
  var panel = ''; // 'list' while the plain ones are up for checking
  function startTying() { // the visitor decides every time; the page only lines the matches up
    stopFilm(); var m = P.matches(draws, pick(), ed.doc());
    if (m.one.some(function (x) { return !refused(x); })) { panel = 'list'; controls(); var first = ask.querySelector('input'); if (first) first.focus({ preventScroll: true }); ask.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); } else askNext(0);
  }
  function paintList(one) {
    var text = ed.doc().text, said = P.show(draws, pick(), ed.doc()).values;
    add(ask, 'p', one.length === 1 ? 'This number fits one piece only. Right?' : 'These ' + one.length + ' numbers each fit one piece only. Untick any that mean something else.');
    if (one.some(function (m) { return m.lone; })) add(ask, 'small', 'First, dates that start unticked: nothing else on their line fits a draw. Tick any that are the draw’s.');
    var list = document.createElement('div'); list.className = 'list'; ask.append(list);
    one.filter(function (m) { return m.lone; }).concat(one.filter(function (m) { return !m.lone; })).forEach(function (m) { // the ones that start unticked come first, so they are seen
      var l = document.createElement('label'), c = document.createElement('input'), a = document.createElement('span'), b = document.createElement('small'); c.type = 'checkbox'; c.checked = wanted(m);
      var from = text.lastIndexOf('\n', m.t.start - 1) + 1, to = text.indexOf('\n', m.t.end); if (to < 0) to = text.length;
      function near(x, y) { var n = text.slice(0, x).split(P.HOLE).length - 1; return text.slice(x, y).replace(/\uFFFC/g, function () { var v = said[n++]; return v ? v.text : P.NONE; }); }
      var x = Math.max(from, m.t.start - 26), y = Math.min(to, m.t.end + 22); // whole words only: half a number would mislead
      if (x > from) while (x < m.t.start && !/\s/.test(text[x - 1])) x++; if (y < to) while (y > m.t.end && !/\s/.test(text[y])) y--;
      a.append((x > from ? '… ' : '') + near(x, m.t.start)); add(a, 'b', m.t.raw); a.append(near(m.t.end, y) + (y < to ? ' …' : '')); b.textContent = P.label(draws, pick(), m.p);
      l.append(c, a, b); list.append(l); c.onchange = function () { answer(m.t, c.checked ? nameOf(m.p) : 'no'); label(); };
    });
    var go = add(ask, 'button', '', function () { tieAll(one); }); go.className = 'big';
    add(ask, 'button', 'Not now', function () { panel = ''; controls(); }).className = 'plain';
    function label() { var k = one.filter(wanted).length; go.textContent = k ? 'Tie ' + (k === 1 ? 'it' : 'these ' + k) : 'Leave them all as typed'; } label();
  }
  function tieAll(one) { // one change, so one Undo takes it back. What was left unticked is a no.
    var list = one.filter(wanted), d = ed.doc(), next = d; panel = ''; one.forEach(function (m) { if (list.indexOf(m) < 0) answer(m.t, 'no'); }); if (!list.length) { controls(); return askNext(0); }
    list.slice().reverse().forEach(function (m) { next = P.splice(next, m.t.start, m.t.end, P.build([m.p])); });
    ed.swap(next, 'tie'); tieIn(list.map(function (m) { return m.p; }), function () { askNext(0); });
  }
  function askNext(from) {
    var m = P.matches(draws, pick(), ed.doc()).many.find(function (x) { return x.t.start >= from && !refused(x); });
    if (m) return offer(m.t, m);
    closeNote(); controls(); (ask.querySelector('button') || $('copy')).focus({ preventScroll: true });
  }
  function offer(t, step) { // "519" -> every piece with exactly that value. `step` when going through the unclear ones.
    stopFilm(); closeNote(); var m = P.matches(draws, pick(), ed.doc()), open = m.many.filter(function (x) { return !refused(x); }), many = open.findIndex(function (x) { return x.t.start === t.start; });
    var hit = m.one.concat(m.many).find(function (x) { return x.t.start === t.start; }), list = hit ? hit.list || [hit.p] : [], near = hit && hit.near || [];
    var r = ed.range(t.start, t.end), box0 = r.getClientRects()[0], win = post.getBoundingClientRect(); if (!box0) return;
    if (box0.top < win.top + 4 || box0.bottom > win.bottom - 4) { post.scrollTop += box0.top - win.top - win.height / 3; paintMarks(); box0 = r.getClientRects()[0]; }
    openNote(box0, function (e) {
      add(e, 'p', !list.length ? 'You typed ' + t.raw + '. No piece of this draw has exactly that value, so it stays yours to check.' : list.length > 1 ? 'You typed ' + t.raw + '. Which one is it?' : 'You typed ' + t.raw + '. Tie it to:');
      list.forEach(function (p) {
        var v = P.value(draws, pick(), p), b = add(e, 'button', '', function () {
          ed.edit(t.start, t.end, P.build([p]), 'tie'); tieIn([p], step ? function () { askNext(t.start + 1); } : null);
        });
        b.className = 'tie'; add(b, 'b', v.text); add(b, 'span', P.label(draws, pick(), p) + (list.length > 1 && near[0] === (p.k || 0) ? ', like the piece beside it' : ''));
      });
      if (step) { add(e, 'button', 'Leave as typed', function () { answer(t, 'no'); askNext(t.end); }).className = 'plain'; add(e, 'small', open.length - many + ' to go'); }
      e.setAttribute('aria-label', 'Tie ' + t.raw);
    });
    note.classList.add('asks'); marks.querySelectorAll('i').forEach(function (i) { var a = i.getBoundingClientRect(); if (Math.abs(a.left - box0.left) < 2 && Math.abs(a.top - box0.bottom) < 6) i.className = 'on'; });
    var b = note.getBoundingClientRect(); if (b.bottom > innerHeight - 8 || box0.top < 8) scrollBy({ top: b.bottom > innerHeight - 8 ? b.bottom - innerHeight + 24 : box0.top - 90, behavior: calm.matches ? 'auto' : 'smooth' });
    if (step) note.focus({ preventScroll: true }); // on the question, never on an answer
  }
  post.addEventListener('click', function (e) {
    e.stopPropagation(); var el = e.target.closest('.piece');
    if (el) { stopFilm(); var x = items.find(function (i) { return i.el === el; }); if (!x) return;
      if (matchMedia('(pointer: fine)').matches) { post.focus({ preventScroll: true }); ed.select(place(x.i) + 1); } // typing carries on after it; a phone keeps its keyboard down
      point(x, true); return; }
    if (ed.where()[0] !== ed.where()[1]) return closeNote();
    var at = ed.where()[0], t = P.typed(ed.doc().text).find(function (y) { return y.start <= at && y.end >= at; }); if (t) offer(t); else closeNote();
  });
  post.addEventListener('mouseover', function (e) { var el = e.target.closest('.piece'); if (el && !busy && note.hidden && matchMedia('(hover: hover)').matches) point(items.find(function (i) { return i.el === el; })); });
  post.addEventListener('mouseout', function (e) { if (e.target.closest('.piece') && !note.classList.contains('asks')) closeNote(); });
  note.addEventListener('click', function (e) { e.stopPropagation(); });
  document.addEventListener('click', function () { if (!justOpened) closeNote(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !note.hidden) { closeNote(); post.focus({ preventScroll: true }); } });
  post.addEventListener('focus', stopFilm);

  /* ---------- the tray: pieces to drop in, by tap or by pulling one out ---------- */
  var TRAY = [['Score', { f: 'crs' }], ['Invitations', { f: 'size' }], ['Date', { f: 'date' }], ['Change', { f: 'diff' }], ['Days since', { f: 'gap' }], ['Tie-break', { f: 'tie' }], ['Draw no.', { f: 'id' }], ['Kind', { f: 'kind' }], ['Score before', { f: 'crs', k: 1 }], ['Date before', { f: 'date', k: 1, s: 'day' }], ['Last five', null]];
  function partOf(p) { return p ? P.build([p]) : P.lastFive(draws, pick()); }
  function drop(p, at) {
    stopFilm(); var d = ed.doc(), s = at === undefined ? ed.where().slice() : [at, at], l = d.text.slice(0, s[0]).slice(-1), r = d.text.slice(s[1], s[1] + 1), part = partOf(p);
    var parts = P.splice(P.splice(part, 0, 0, P.build([l && !/[\s(#]/.test(l) ? (p ? ' ' : '\n') : ''])), 1e9, 1e9, P.build([r && /[\p{L}\p{N}\uFFFC]/u.test(r) ? ' ' : '']));
    ed.edit(s[0], s[1], parts, 'drop'); tieIn(part.pieces);
  }
  function hold(el, p, onTap) { // tap to drop at the caret, or pull it into the post with its thread behind it
    var from = null, moved = false, bar = $('caret'), at = null;
    function stop() { from = null; pill.style.opacity = 0; bar.hidden = true; svg.replaceChildren(); paintThreads(); document.body.classList.remove('pulling'); }
    el.addEventListener('pointerdown', function (e) { if (e.button) return; if (document.activeElement === post) e.preventDefault(); from = [e.clientX, e.clientY]; moved = false; at = null; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', function (e) {
      if (!from) return; if (!moved && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 7) return;
      if (!moved) { moved = true; stopFilm(); closeNote(); document.body.classList.add('pulling'); var v = p && P.value(draws, pick(), p); pill.textContent = v ? v.text : el.textContent; }
      e.preventDefault(); var s = stage.getBoundingClientRect(), x = e.clientX - s.left, y = e.clientY - s.top, a = box(source(p) || el);
      pill.style.opacity = 1; pill.style.transform = 'translate(' + (x - pill.offsetWidth / 2) + 'px,' + (y - 46) + 'px)';
      svg.replaceChildren(); var line = document.createElementNS('http://www.w3.org/2000/svg', 'path'), ax = (a.l + a.r) / 2; line.setAttribute('d', 'M' + ax + ',' + a.b + ' C' + ax + ',' + (a.b + 60) + ' ' + x + ',' + (y - 90) + ' ' + x + ',' + (y - 20)); line.classList.add('on'); svg.append(line);
      at = under(e.clientX, e.clientY); bar.hidden = at === null;
      if (at !== null) { var c = ed.range(at, at), q = c.getClientRects()[0] || (c.startContainer.nodeType === 3 && grow(c)) || post.getBoundingClientRect(); bar.style.cssText = 'left:' + (q.left - s.left - 1) + 'px;top:' + (q.top - s.top) + 'px;height:' + Math.min(26, q.height) + 'px'; }
    });
    el.addEventListener('pointerup', function () { var go = from, to = at, m = moved; stop(); if (!go) return; if (m) { el.dataset.pulled = 1; setTimeout(function () { delete el.dataset.pulled; }, 50); if (to !== null) drop(p, to); } });
    el.addEventListener('pointercancel', stop);
    if (onTap) el.addEventListener('click', function (e) { e.stopPropagation(); if (!el.dataset.pulled) drop(p); });
  }
  function grow(c) { var r = document.createRange(); r.selectNodeContents(c.startContainer); return r.getClientRects()[0]; }
  function source(p) { var v = p && P.value(draws, pick(), p); return v && !v.base ? target({ p: p, v: v }) : null; }
  function under(x, y) { // the place in the post beneath a finger
    var b = post.getBoundingClientRect(); if (x < b.left || x > b.right || y < b.top || y > b.bottom) return null;
    var c = document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null, node = c && c.offsetNode, off = c && c.offset;
    if (!c && document.caretRangeFromPoint) { var r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
    var at = node ? ed.toPost(node, off) : null; return at === null ? ed.doc().text.length : at;
  }
  $('tray').append.apply($('tray'), TRAY.map(function (t) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t[0]; b.className = 'chip'; hold(b, t[1], true); return b; }));

  /* ---------- what the page plays by itself ---------- */
  function opener() {
    // On draw day the page opens on that day's draw. Otherwise on the latest Canadian Experience Class one.
    var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
    if (F.days(today, draws[0].date) <= 1) return draws[0];
    return draws.find(function (d) { return d.kind === 'cec'; }) || draws[0];
  }
  function sampleOf(id) { return Object.assign(P.sample(draws, byId(id)), { sample: true }); }
  function show(id, pace) { chosen = id; paintLedger(pick()); ed.load(sampleOf(id)); return move(id, pace); }
  var film = false;
  function playFilm() {
    var first = opener().id, others = ['454', '455'].filter(function (id) { return byId(id) && id !== first; });
    film = true; var me = show(first, 760);
    others.concat([first]).forEach(function (id, i, all) { me = me.then(function () { return rest(i ? 1700 : 2600); }).then(function () { return show(id, i === all.length - 1 ? 420 : 460); }); });
    me.then(function () { film = false; controls(); }, function () {});
  }
  function stopFilm() { touched = true; if (busy || film) { film = false; refresh(); } } // the visitor takes over: land where we are

  /* ---------- controls ---------- */
  function count(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function newer() { var n = draws.find(function (d) { return d.kind === pick().kind; }); return mine() && !asking() && n.id !== pick().id ? n : null; }
  function old() { var d = ed.doc(); var a = about[d.post]; return !d.sample && a && a !== chosen && /[\p{L}\p{N}]/u.test(d.text) ? byId(a) : null; } // words written for another draw
  function controls() {
    var next = newer(), was = old(), m = mine() && !asking() ? P.matches(draws, pick(), ed.doc()) : null, d = ed.doc(), n = m ? m.one.concat(m.many).filter(function (x) { return !refused(x); }).length : 0;
    if (panel && !(m && m.one.length)) panel = '';
    $('go').textContent = next ? 'Move to ' + F.sayDate(next.date, 'day') : mine() ? 'Paste another post' : 'Paste your own post';
    $('pause').textContent = mine() ? 'Back to sample' : film ? (paused ? 'Play' : 'Pause') : 'Play again'; $('pause').hidden = calm.matches && !mine();
    $('undo').disabled = !ed.canUndo(); document.body.classList.toggle('mine', mine()); document.body.classList.toggle('listing', panel === 'list'); post.classList.toggle('empty', !d.text);
    var list = ask.querySelector('.list'), down = list ? list.scrollTop : 0, held = Array.prototype.indexOf.call(ask.querySelectorAll('button, input'), document.activeElement);
    ask.replaceChildren();
    if (asking()) {
      var could = P.mentioned(draws, d.text); add(ask, 'p', 'Which draw is this post about? Tap its row' + (could.length ? ', or:' : '.'));
      could.forEach(function (x) { add(ask, 'button', F.sayDate(x.date, x.date.slice(0, 4) === draws[0].date.slice(0, 4) ? 'short' : 'shortyear') + ', ' + x.short, function () { choose(x.id); }); });
    } else if (panel) paintList(m.one);
    else {
      if (was) { add(ask, 'p', 'The ticked pieces now say ' + F.sayDate(pick().date, 'day') + '. Every other word is what you wrote for ' + F.sayDate(was.date, 'day') + '. Reread it before you post.'); add(ask, 'button', 'I’ve reread it', function () { about[ed.doc().post] = chosen; controls(); }).className = 'plain'; }
      if (n) add(ask, 'button', 'Tie ' + count(n, 'typed number'), startTying).className = 'big';
    }
    ask.hidden = !ask.children.length; list = ask.querySelector('.list'); if (list) list.scrollTop = down; // redrawing keeps your place
    if (held >= 0) { var again = ask.querySelectorAll('button, input')[held]; if (again) again.focus({ preventScroll: true }); }
    pic.hidden = $('save').disabled = asking();
    paintNews();
  }
  function choose(id) {
    touched = true; film = false; if (news === id) news = '';
    if (!mine()) return void show(id, 300).catch(function () {});
    if (asking()) { about[ed.doc().post] = id; chosen = id; paintLedger(pick()); refresh(); return startTying(); }
    if (id === chosen) { stopFilm(); return controls(); }
    move(id, 320).catch(function () {});
  }
  function blank() { ed.swap(Object.assign(P.build([]), { post: newPost(chosen) }), 'new'); }
  $('go').onclick = function () {
    var n = newer(); if (n) return choose(n.id);
    stopFilm(); pasted.had = false; blank(); post.focus({ preventScroll: narrow.matches });
    if (narrow.matches) document.querySelector('.phone').scrollIntoView({ block: 'start' });
    // One tap where the browser allows it. Where it doesn't, the empty post is waiting for a paste.
    if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (t) { if (t.trim() && !ed.doc().text) ed.paste(t); }, function () {});
  };
  $('pause').onclick = function () {
    if (mine()) { stopFilm(); ed.swap(sampleOf(chosen), 'new'); return void move(chosen, 300).catch(function () {}); } // undo brings the post back
    if (film) { paused = !paused; controls(); } else playFilm();
  };
  $('undo').onclick = function () { stopFilm(); ed.undo(); };

  function flash(b, s, long) { var was = b.dataset.was || b.textContent; b.dataset.was = was; b.textContent = s; clearTimeout(b.t); b.t = setTimeout(function () { b.textContent = was; }, long ? 5000 : 2200); }
  $('copy').onclick = function () {
    stopFilm(); var b = this, text = P.show(draws, pick(), ed.doc()).text, gaps = items.filter(function (x) { return !x.v; }).length, was = old();
    var done = function () { flash(b, gaps ? 'Copied, ' + count(gaps, 'blank') + ' to fill' : was ? 'Copied. Reread it first' : state === 'old' ? 'Copied from older rows' : 'Copied', gaps || was || state === 'old'); };
    var byHand = function () {
      var t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
      var ok = document.execCommand('copy'); t.remove(); if (ok) done(); else flash(b, 'Copy blocked');
    };
    if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(text).then(done, byHand); else byHand();
  };
  $('save').onclick = function () {
    stopFilm(); var b = this, d = pick(), c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    window.Picture.draw(c.getContext('2d'), 1, F.back(draws, d, 5), FULL);
    c.toBlob(function (blob) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'draw-' + d.id + '-' + d.date + '.png'; document.body.append(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); flash(b, 'Saved');
    }, 'image/png');
  };

  /* ---------- posts to borrow ---------- */
  $('slips').append.apply($('slips'), [
    ['A short one', 'New CEC draw!\n\nOn October 15, 2026, 2,500 people were invited. The lowest score was 519, up 1 point from 518.\n\nInvited? You have 60 days to apply. Questions: (519) 555-0142.'],
    ['One with a table', 'Provincial draws this fall\n\nNov 23: 1,999 invited, 673\nOct 26: 792 invited, 761\nOct 13: 752 invited, 772\n\nWe’re open until 6 on Thursdays.'],
    ['One in French', 'Nouvelle ronde, catégorie de l’expérience canadienne (#446)\n\n2,000 invitations, note minimale de 518.\n\nUne question ? Écrivez-nous.']
  ].map(function (s) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'slip'; add(b, 'b', s[0]); add(b, 'span', s[1]);
    b.onclick = function () { stopFilm(); blank(); pasted.had = false; ed.paste(s[1]); stage.scrollIntoView({ block: 'start' }); var q = ask.querySelector('button'); if (q) q.focus({ preventScroll: true }); };
    return b;
  }));

  /* ---------- the live feed, with a dated saved copy behind it ---------- */
  var readAt = 0, state = '', reading = false, news = ''; // state: '' while first reading, 'live', or 'old' when the feed stops answering
  function clock(t) { return new Date(t).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }); }
  function load() {
    if (reading) return Promise.resolve(); reading = true;
    $('retry').hidden = true; if (state !== 'live') $('source').textContent = 'Reading the feed';
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 8000);
    return fetch(F.FEED_URL, { signal: stop.signal, cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { var fresh = F.parseFeed(j); if (chosen && !fresh.some(function (d) { return d.id === chosen; })) throw new Error('The chosen draw is missing'); return fresh; })
      .catch(function () { return null; })
      .then(function (fresh) {
        clearTimeout(timer); reading = false; if (fresh) readAt = Date.now(); state = fresh ? 'live' : 'old';
        var since = readAt ? clock(readAt) : F.sayDate(window.SAVED_COPY.savedOn);
        $('source').textContent = fresh ? 'Live from canada.ca, read at ' + since + (fresh.holes.some(function (h) { return h.n > parseInt(fresh[0].id, 10); }) ? '. Its newest row can’t be read yet.' : '') : 'The live feed isn’t answering. These rows are ' + (readAt ? 'from ' + since : 'a copy saved ' + since) + ', so check for a newer draw.';
        $('retry').hidden = !!fresh; document.body.classList.toggle('stale', !fresh); $('say').textContent = fresh ? LEAD : 'The live feed isn’t answering. Ticked numbers are from ' + (readAt ? since : 'a copy saved ' + since) + '.';
        $('tied').textContent = fresh ? 'Tied to the feed' : 'Tied to older rows';
        if (fresh) adopt(fresh);
      });
  }
  var LEAD = $('say').textContent;
  function adopt(fresh) { // new rows replace the old ones everywhere at once, and stop anything that was still using them
    if (JSON.stringify([fresh, fresh.holes]) === JSON.stringify([draws, draws.holes])) return;
    var added = fresh[0].id !== draws[0].id ? fresh[0].id : ''; draws = fresh; painted = ''; paintKinds(); if (!chosen) return;
    if (!touched && !paused && !calm.matches && (film || added)) return playFilm(); // nobody has touched it: play it again from the right rows
    if (added) { news = added; document.title = 'New draw: ' + draws[0].short + ', ' + F.sayDate(draws[0].date, 'short'); }
    film = false; closeNote(); paintLedger(pick(), asking()); refresh();
  }
  function paintNews() { // a newer draw never moves the post by itself
    var d = news && byId(news), show = d && !asking() && chosen !== news; $('news').hidden = !show; if (!show) { if (!news) document.title = TITLE; return; }
    $('news').replaceChildren(); add($('news'), 'b', 'New draw: ' + d.short + ', ' + F.sayDate(d.date, 'day')); add($('news'), 'button', 'Use it', function () { choose(d.id); });
  }
  var TITLE = document.title;
  $('retry').onclick = load;
  // Left open on draw day: look again every three minutes, and on coming back to the tab.
  setInterval(function () { if (!document.hidden) load(); }, 18e4);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (film && !paused) { paused = true; stage.dataset.slept = 1; } } else { if (stage.dataset.slept) { delete stage.dataset.slept; paused = false; } if (state && Date.now() - readAt > 6e4) load(); }
    controls();
  });

  var queued = 0;
  function relayout() { cancelAnimationFrame(queued); queued = requestAnimationFrame(function () { if (!busy) { paintThreads(); paintMarks(); settlePic(); } }); }
  addEventListener('resize', function () { closeNote(); relayout(); });
  post.addEventListener('scroll', function () { if (!note.classList.contains('asks')) note.hidden = true; if (!busy) { paintThreads(); paintMarks(); } }, { passive: true });
  scroll.addEventListener('scroll', function () { if (!busy) paintThreads(); }, { passive: true });
  calm.addEventListener('change', function () { if (calm.matches) stopFilm(); controls(); });

  paintKinds(); chosen = opener().id; paintLedger(pick()); ed.load(sampleOf(chosen)); refresh();
  var feed = load();
  // Numbers are on screen from the first frame. The film starts once the letters have loaded and the feed has had a moment.
  Promise.race([Promise.all([feed, document.fonts.ready, document.fonts.load('800 20px ArchivoWide')]), new Promise(function (r) { setTimeout(r, 1500); })]).then(function () { if (!touched && !calm.matches) playFilm(); else relayout(); });
  document.fonts.ready.then(relayout);
})();
