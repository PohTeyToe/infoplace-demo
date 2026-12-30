/* A small text editor whose pieces are single, solid characters: you can type around one, copy it or delete it, not change it.
   It holds a post ({ text, pieces }) and knows nothing about draws; `hooks` tells it what each piece says. */
(function (root) {
  'use strict';
  var P = root.Pieces, HOLE = P.HOLE, GAP = '\u200B'; // GAP gives the caret somewhere to stand beside a piece; it is never part of the post

  root.Editor = function (el, hooks) {
    var doc = P.build([]), caret = [0, 0], past = [], future = [], lastKind = '', lastTime = 0, OURS = 'application/x-draw-day-pieces', TAB = Math.random();

    /* ---------- post -> page ---------- */
    function draw(d) {
      doc = d; var segs = d.text.split(HOLE); el.replaceChildren();
      segs.forEach(function (s, i) {
        el.append(document.createTextNode(s || GAP));
        if (i < segs.length - 1) {
          var p = d.pieces[i], b = document.createElement('span');
          b.className = 'piece'; b.contentEditable = 'false'; b.dataset.p = [p.f, p.k || 0, p.s || ''].join('/'); b.setAttribute('role', 'button'); b.tabIndex = -1; el.append(b);
        }
      });
      var end = document.createElement('br'); end.dataset.end = 1; el.append(end); // lets the caret sit on an empty last line
      hooks.fill(els());
    }
    function els() { return Array.prototype.slice.call(el.querySelectorAll('.piece')); }

    /* ---------- page -> post ---------- */
    function read(node) {
      var out = { text: '', pieces: [], odd: false };
      (function walk(n) {
        n.childNodes.forEach(function (c) {
          if (c.nodeType === 3) { out.text += c.data.replace(/[\u200B\uFFFC]/g, ''); return; }
          if (c.nodeType !== 1) return;
          if (c.dataset.p) { var a = c.dataset.p.split('/'), p = { f: a[0] }; if (Number(a[1])) p.k = Number(a[1]); if (a[2]) p.s = a[2]; out.text += HOLE; out.pieces.push(p); return; }
          if (c.dataset.end) return;
          out.odd = true;
          if (c.tagName === 'BR') out.text += '\n'; else { if (/^(DIV|P)$/.test(c.tagName) && out.text && !/\n$/.test(out.text)) out.text += '\n'; walk(c); }
        });
      })(node);
      return out;
    }
    function toPost(node, off) { // a place on the page, as a position in the post
      if (!el.contains(node)) return null;
      var host = (node.nodeType === 1 ? node : node.parentNode).closest('.piece'), r = document.createRange(); r.setStart(el, 0);
      if (host) r.setEndAfter(host); else r.setEnd(node, off);
      return read(r.cloneContents()).text.length;
    }
    function toPage(at) {
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) {
          var bare = n.data === GAP ? 0 : n.data.length;
          if (at <= bare) return [n, bare ? at : n.data.length]; at -= bare;
        } else if (n.dataset.p) at -= 1;
      }
      return [el, el.childNodes.length - 1];
    }
    function range(a, b) { var r = document.createRange(), s = toPage(a), e = toPage(b); r.setStart(s[0], s[1]); r.setEnd(e[0], e[1]); return r; }
    function select(a, b) { caret = [a, b === undefined ? a : b]; if (document.activeElement !== el) return; var s = getSelection(), r = range(caret[0], caret[1]); s.removeAllRanges(); s.addRange(r); }
    function where() { // the selection, or the last one there was
      var s = getSelection();
      if (s.rangeCount && el.contains(s.anchorNode) && el.contains(s.focusNode)) { var a = toPost(s.anchorNode, s.anchorOffset), b = toPost(s.focusNode, s.focusOffset); caret = [Math.min(a, b), Math.max(a, b)]; }
      caret = caret.map(function (x) { return Math.max(0, Math.min(doc.text.length, x)); });
      return caret;
    }

    /* ---------- changes, each one undoable ---------- */
    function remember(kind) {
      var now = Date.now(), same = kind === 'type' && lastKind === 'type' && now - lastTime < 1200;
      if (!same) { past.push({ doc: doc, caret: caret.slice() }); if (past.length > 200) past.shift(); }
      future = []; lastKind = kind; lastTime = now;
    }
    function put(next, at, kind) { var a = P.apart(next, at); next = a.doc; at = a.caret; remember(kind); draw(hooks.mark(next, doc)); select(at); hooks.changed(kind); }
    function edit(a, b, add, kind) { if (a === b && !add.text) return; put(P.splice(doc, a, b, add), a + add.text.length, kind); }
    function step(from, to) {
      if (!from.length) return; to.push({ doc: doc, caret: caret.slice() }); var s = from.pop(); lastKind = '';
      draw(s.doc); select(Math.min(s.caret[0], s.doc.text.length)); hooks.changed('undo');
    }
    function undo() { step(past, future); } function redo() { step(future, past); }

    var before = null;
    el.addEventListener('beforeinput', function (e) {
      hooks.touched(); var t = e.inputType, sel = where();
      if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); return t === 'historyUndo' ? undo() : redo(); }
      before = { doc: doc, caret: caret.slice() };
      if (e.isComposing || !e.cancelable || t === 'insertCompositionText') return; // phone keyboards: read the result afterwards
      var r = e.getTargetRanges && e.getTargetRanges()[0], a = r ? toPost(r.startContainer, r.startOffset) : sel[0], b = r ? toPost(r.endContainer, r.endOffset) : sel[1];
      if (a === null || b === null) { a = sel[0]; b = sel[1]; } if (a > b) { var x = a; a = b; b = x; }
      if (/^delete/.test(t)) {
        e.preventDefault();
        if (sel[0] !== sel[1]) { a = sel[0]; b = sel[1]; } else if (a === b) { if (/Forward/.test(t)) b = Math.min(doc.text.length, b + 1); else a = Math.max(0, a - 1); }
        return edit(a, b, P.build([]), 'delete');
      }
      if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); return edit(a, b, P.build(['\n']), 'type'); }
      if (/^insert(Text|ReplacementText)$/.test(t)) {
        var s = e.data !== null && e.data !== undefined ? e.data : e.dataTransfer ? e.dataTransfer.getData('text/plain') : null; if (s === null) return;
        e.preventDefault(); return edit(a, b, P.build([s]), 'type');
      }
      e.preventDefault(); // bold, lists, dropped pages: a post is plain text
    });
    function settle() { // after a phone keyboard has changed the page itself
      var now = read(el); if (now.text === doc.text && !now.odd) return; now = P.follow(doc, now);
      var was = before || { doc: doc, caret: caret }, at = where()[0], apart = P.apart(now, at), fresh = hooks.mark(apart.doc, was.doc); at = apart.caret;
      doc = was.doc; caret = was.caret; remember('type'); at = Math.min(at, fresh.text.length); draw(fresh); select(at); before = null; hooks.changed('type');
    }
    el.addEventListener('input', function (e) { if (!e.isComposing) settle(); });
    el.addEventListener('compositionend', function () { setTimeout(settle, 0); });
    el.addEventListener('keydown', function (e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return; var k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); hooks.touched(); if (e.shiftKey) redo(); else undo(); } else if (k === 'y') { e.preventDefault(); hooks.touched(); redo(); }
    });

    /* ---------- the clipboard: plain text out, plain text in, pieces kept when they come from this post ---------- */
    function take(e, cut) {
      var s = where(); if (s[0] === s[1]) return; hooks.touched(); e.preventDefault();
      var part = P.slice(doc, s[0], s[1]), said = hooks.say(part); e.clipboardData.setData('text/plain', said);
      e.clipboardData.setData(OURS, JSON.stringify({ said: said, text: part.text, pieces: part.pieces, ids: part.ids, tab: TAB })); // travels with the copy, so nothing else can be taken for it
      if (cut) edit(s[0], s[1], P.build([]), 'cut');
    }
    el.addEventListener('copy', function (e) { take(e); }); el.addEventListener('cut', function (e) { take(e, true); });
    function clean(s) { return s.replace(/\r\n?/g, '\n').replace(/[\u200B\uFFFC]/g, '').replace(/\u00a0/g, ' ').replace(/[ \t]*\n(?:[ \t]*\n){2,}[ \t]*/g, '\n\n'); }
    function own(raw) { // pieces copied here come back as pieces, as long as they still say what was copied
      try { var c = JSON.parse(raw), part = { text: c.text, pieces: c.pieces, ids: c.tab === TAB ? c.ids : P.build([c.text.split(HOLE).join('x')]).ids }; if (part.pieces.every(function (p) { return P.NAMES[p.f]; }) && part.text.split(HOLE).length - 1 === part.pieces.length && hooks.say(part) === c.said) return part; } catch (e) { /* not ours */ }
      return null;
    }
    function paste(s, part) { hooks.touched(); var at = where(); edit(at[0], at[1], part || P.build([clean(s)]), 'paste'); }
    el.addEventListener('paste', function (e) { e.preventDefault(); paste(e.clipboardData.getData('text/plain'), own(e.clipboardData.getData(OURS))); });
    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
    el.addEventListener('drop', function (e) { e.preventDefault(); });

    return {
      doc: function () { return doc; }, els: els, range: range, where: where, select: select, toPost: toPost, undo: undo, redo: redo, paste: paste,
      canUndo: function () { return past.length > 0; },
      load: function (d) { draw(d); caret = [d.text.length, d.text.length]; }, // a new post on the table: nothing to undo
      swap: function (d, kind) { put(d, d.text.length, kind); }, // a new post in place of this one: undo brings the old one back
      edit: edit
    };
  };
})(this);
