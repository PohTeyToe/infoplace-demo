/* The promise lives here. A post is plain text with holes in it, and a list saying which piece sits in each hole.
   A piece is stored as "lowest score of this draw", never as "550". Its number is read from the feed each time it is
   shown or copied, so a ticked piece cannot differ from the feed, whatever happens to the text around it. */
(function (root) {
  'use strict';
  var Feed = (typeof module !== 'undefined' && module.exports) ? require('./feed.js') : root.Feed;
  var HOLE = '\uFFFC', NONE = '____', DEEP = 5; // how many draws back a piece may reach

  /* ---------- what a piece says ---------- */
  // { f: field, k: draws back, 0 is the chosen one, s: how a date or kind is written }
  var NAMES = { crs: 'lowest score', size: 'invitations', date: 'date', id: 'draw number', tie: 'tie-break', diff: 'change in lowest score', gap: 'days since the draw before', kind: 'kind of draw' };

  function value(draws, draw, p) {
    var rows = Feed.back(draws, draw, DEEP + 1), d = rows[p.k || 0], b = rows[(p.k || 0) + 1], text;
    if (!d) return null;
    if (p.f === 'diff' || p.f === 'gap') {
      if (!b) return null;
      var n = p.f === 'gap' ? Feed.days(d.date, b.date) : d.crs - b.crs, many = Math.abs(n) === 1 ? '' : 's';
      text = p.f === 'gap' ? n + ' day' + many : n ? (n > 0 ? 'up ' : 'down ') + Math.abs(n) + ' point' + many : 'no change';
      return { text: text, row: d, base: b, n: n };
    }
    if (p.f === 'tie') { if (!d.tie) return null; text = Feed.sayDate(d.tie.date) + ' at ' + d.tie.time + (d.tie.zone ? ' ' + d.tie.zone : ''); }
    else text = p.f === 'size' ? Feed.commas(d.size) : p.f === 'date' ? Feed.sayDate(d.date, p.s) : p.f === 'kind' ? (p.s === 'short' ? d.short : d.name) : String(d[p.f]);
    return { text: text, row: d };
  }
  function label(draws, draw, p) { // "lowest score, Oct 15"
    var v = value(draws, draw, p), d = v && v.row; return NAMES[p.f] + (d ? ', ' + Feed.sayDate(d.date, 'short') : '');
  }

  /* ---------- the post ---------- */
  // { text, pieces, ids }: every character keeps its own number for life. Whatever is typed, tied, undone or redrawn around
  // it, a number typed by hand is still the same one, so a decision about it can be remembered against it.
  var last = 0;
  function fresh(n) { var out = []; while (n--) out.push(++last); return out; }
  function key(doc, t) { return doc.ids[t.start] + ':' + t.raw; }
  function build(parts) { // strings and pieces, in order
    var doc = { text: '', pieces: [] };
    parts.forEach(function (x) { if (typeof x === 'string') doc.text += x.split(HOLE).join(''); else { doc.text += HOLE; doc.pieces.push(x); } });
    doc.ids = fresh(doc.text.length); return doc;
  }
  function holes(text) { return text.split(HOLE).length - 1; }
  function slice(doc, a, b) { var n = holes(doc.text.slice(0, a)), t = doc.text.slice(a, b); return { text: t, pieces: doc.pieces.slice(n, n + holes(t)), ids: doc.ids.slice(a, b) }; }
  function splice(doc, a, b, put) {
    var l = slice(doc, 0, a), r = slice(doc, b, doc.text.length);
    return { text: l.text + put.text + r.text, pieces: l.pieces.concat(put.pieces, r.pieces), ids: l.ids.concat(put.ids, r.ids) };
  }
  function follow(old, now) { // the same post after something else changed its text: what is still there is still itself
    var a = 0, z = 0, most = Math.min(old.text.length, now.text.length);
    while (a < most && old.text[a] === now.text[a]) a++; while (z < most - a && old.text[old.text.length - 1 - z] === now.text[now.text.length - 1 - z]) z++;
    return { text: now.text, pieces: now.pieces, ids: old.ids.slice(0, a).concat(fresh(now.text.length - a - z), old.ids.slice(old.ids.length - z)) };
  }
  // A piece never touches a digit or a letter, or 550 and a typed 0 would be copied as 5500. A space goes in between.
  var AFTER = /^(?:[\p{L}\p{N}\uFFFC]|[.,:/–−-]\d)/u, BEFORE = /(?:[\p{L}\p{N}\uFFFC]|\d[.,:/–−-])$/u;
  function apart(doc, caret) {
    var t = doc.text, out = '', ids = [], at = caret || 0;
    for (var i = 0; i < t.length; i++) {
      if (t[i] === HOLE && i && BEFORE.test(t.slice(Math.max(0, i - 2), i)) && !/\s$/.test(out)) { out += ' '; ids.push(++last); if (i < (caret || 0)) at++; }
      out += t[i]; ids.push(doc.ids[i]);
      if (t[i] === HOLE && AFTER.test(t.slice(i + 1, i + 3))) { out += ' '; ids.push(++last); if (i + 1 < (caret || 0)) at++; }
    }
    return { doc: Object.assign({}, doc, { text: out, ids: ids }), caret: at };
  }

  function show(draws, draw, doc) { // every piece's words, in order; null where the feed has nothing to say
    var said = '', n = 0, out = [];
    doc.text.split('').forEach(function (c) {
      if (c !== HOLE) { said += c; return; }
      var p = doc.pieces[n++], v = value(draws, draw, p);
      if (v && p.f === 'diff' && /(^|\n|[.!?]\s)\s*$/.test(said.slice(-8))) v.text = v.text.charAt(0).toUpperCase() + v.text.slice(1);
      said += v ? v.text : NONE; out.push(v);
    });
    return { text: said, values: out };
  }

  /* ---------- numbers and dates typed by hand ---------- */
  var MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?';
  var DAY = '(?:' + MON + '\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?!:\\d|,\\d{3})(?:,?\\s+20\\d\\d\\b)?|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MON + '(?:,?\\s+20\\d\\d\\b)?|\\b20\\d\\d-\\d\\d-\\d\\d\\b)';
  var SKIP = 'https?:\\/\\/\\S+|www\\.\\S+|[\\w.+-]{1,64}@[\\w-]{1,64}\\.[\\w.]{1,64}|(?:\\+?1[\\s.-]?)?\\(?\\b\\d{3}\\)?[\\s.-]+\\d{3}[\\s.-]\\d{4}\\b'; // links, email, phone numbers
  var TYPED = new RegExp('(' + SKIP + ')|(' + DAY + ',?\\s+(?:at\\s+)?\\d{1,2}:\\d\\d:\\d\\d(?:\\s*UTC\\b)?)|(' + DAY + ')|(\\b(?:up|down)\\s+\\d+(?:\\s+points?)?\\b)|(\\b\\d+\\s+days?\\b)|([$#+]?\\d(?:[\\d,.:]*\\d)?%?)', 'gi');

  function typed(text) { // where they are. Nothing here decides what they mean.
    var out = [], m; TYPED.lastIndex = 0;
    while ((m = TYPED.exec(text))) if (!m[1]) out.push({ glued: /[\p{L}\p{N}]/u.test(text.slice(TYPED.lastIndex, TYPED.lastIndex + 1)) || /[\p{L}\p{N}]$/u.test(text.slice(Math.max(0, m.index - 1), m.index)), start: m.index, end: m.index + m[0].length, raw: m[0], type: m[2] ? 'tie' : m[3] ? 'date' : m[4] ? 'diff' : m[5] ? 'gap' : 'number' });
    return out;
  }
  function readDay(raw) {
    var iso = /(20\d\d)-(\d\d)-(\d\d)/.exec(raw); if (iso) return { y: iso[1], md: iso[2] + '-' + iso[3], s: 'long' };
    var mon = /[a-z]{3,}/i.exec(raw.replace(/\d+(?:st|nd|rd|th)|\bof\b|\bat\b/gi, function (x) { return x.replace(/[a-z]/gi, ' '); })), y = /\b20\d\d\b/.exec(raw), d = /\b(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(raw);
    var i = Feed.MONTHS.findIndex(function (x) { return x.slice(0, 3).toLowerCase() === mon[0].slice(0, 3).toLowerCase(); }), full = mon[0].length > 4 || /^(may|june|july)$/i.test(mon[0]);
    return { y: y ? y[0] : '', md: ('0' + (i + 1)).slice(-2) + '-' + ('0' + d[1]).slice(-2), s: full ? (y ? 'long' : 'day') : (y ? 'shortyear' : 'short') };
  }
  function sameDay(q, iso) { return iso.slice(5) === q.md && (!q.y || q.y === iso.slice(0, 4)); }

  // The pieces that have exactly this value for the chosen draw or the few before it. All of them; the person picks.
  function offers(draws, draw, t) {
    if (t.glued) return []; // "519th", "v550"
    var out = [], rows = Feed.back(draws, draw, DEEP), plain = /^#?(\d{1,3}(?:,\d{3})+|\d+)$/.exec(t.raw), n = plain && Number(plain[1].replace(/,/g, ''));
    rows.forEach(function (d, k) {
      if (t.type === 'date') { var q = readDay(t.raw); if (sameDay(q, d.date)) out.push({ f: 'date', k: k, s: q.s }); }
      if (t.type === 'number' && plain) {
        if (n === d.crs && t.raw[0] !== '#') out.push({ f: 'crs', k: k });
        if (n === d.size && t.raw[0] !== '#') out.push({ f: 'size', k: k });
        if (String(n) === d.id) out.push({ f: 'id', k: k });
      }
      if (t.type === 'tie' && d.tie) { var c = /(\d{1,2}):(\d\d:\d\d)\s*(UTC)?/i.exec(t.raw), day = readDay(t.raw.slice(0, c.index)); if (day.y && sameDay(day, d.tie.date) && ('0' + c[1]).slice(-2) + ':' + c[2] === d.tie.time && !!c[3] === !!d.tie.zone) out.push({ f: 'tie', k: k }); }
      if (!k && (t.type === 'diff' || t.type === 'gap')) { // only for the chosen draw: "within 30 days" is near enough to some old gap
        var v = value(draws, draw, { f: t.type, k: k }), num = Number(/\d+/.exec(t.raw)[0]);
        if (v && Math.abs(v.n) === num && num > 0 && (t.type === 'gap' || (v.n > 0) === /up/i.test(t.raw))) out.push({ f: t.type, k: k });
      }
    });
    return out;
  }

  // When a number fits several draws: the ones already tied beside it come first. Same line, nearest first; or, in a table
  // copied one cell to a line, the date or draw number the row began with.
  function beside(doc, at) {
    var n = 0, spots = []; for (var i = 0; i < doc.text.length; i++) if (doc.text[i] === HOLE) spots.push({ at: i, p: doc.pieces[n++] });
    var from = doc.text.lastIndexOf('\n', at - 1) + 1, to = doc.text.indexOf('\n', at); if (to < 0) to = doc.text.length;
    var line = spots.filter(function (s) { return s.at >= from && s.at < to && s.p.f !== 'kind'; }).sort(function (a, b) { return Math.abs(a.at - at) - Math.abs(b.at - at); });
    if (line.length) return line.map(function (s) { return s.p.k || 0; });
    if (/\s/.test(doc.text.slice(from, to).trim())) return []; // a sentence, not a cell
    for (var left = 14; from > 0 && left; ) {
      to = from - 1; from = doc.text.lastIndexOf('\n', to - 1) + 1; var cell = doc.text.slice(from, to).trim(); if (!cell) continue; left--;
      if (cell.split(/\s+/).length > 6 || /[.!?]$/.test(cell)) return [];
      var key = spots.find(function (s) { return s.at >= from && s.at < to && (s.p.f === 'date' || s.p.f === 'id'); }); if (key) return [key.p.k || 0];
    }
    return [];
  }
  // Every typed number a piece could be, sorted into those with one match and those that need a decision.
  function matches(draws, draw, doc) {
    var out = { one: [], many: [] };
    typed(doc.text).forEach(function (t) {
      var list = offers(draws, draw, t); if (!list.length) return; if (list.length === 1) return void out.one.push({ t: t, p: list[0] });
      var near = beside(doc, t.start), rank = function (p) { var i = near.indexOf(p.k || 0); return i < 0 ? 99 : i; };
      out.many.push({ t: t, list: list.map(function (p, i) { return [p, i]; }).sort(function (a, b) { return rank(a[0]) - rank(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; }), near: near });
    });
    // A date alone in a sentence-length line, where nothing else fits a draw, is as likely a webinar. It starts unticked.
    // Tables, labels ("Date: October 15") and lines that also have a draw's numbers are not touched by this.
    out.one.forEach(function (m) {
      if (m.t.type !== 'date') return; var from = doc.text.lastIndexOf('\n', m.t.start - 1) + 1, to = doc.text.indexOf('\n', m.t.end); if (to < 0) to = doc.text.length;
      var others = out.one.concat(out.many).some(function (x) { return x !== m && x.t.start >= from && x.t.end <= to; }) || doc.text.slice(from, to).indexOf(HOLE) >= 0;
      m.lone = !others && ((doc.text.slice(from, m.t.start) + ' ' + doc.text.slice(m.t.end, to)).match(/[\p{L}\p{N}]+/gu) || []).length > 3;
    });
    return out;
  }

  // Draws whose date or number is written in the post, in the order they appear. For asking, not for deciding.
  function mentioned(draws, text) {
    var out = [];
    typed(text).forEach(function (t) {
      var fit = [];
      if (t.type === 'date') { var q = readDay(t.raw), all = draws.filter(function (d) { return sameDay(q, d.date); }); fit = all.filter(function (d) { return d.date === (all[0] && all[0].date); }); }
      if (t.type === 'number' && (t.raw[0] === '#' || /\b(?:draw|round)\s*$/i.test(text.slice(0, t.start)))) fit = draws.filter(function (d) { return d.id === t.raw.replace('#', ''); });
      fit.forEach(function (d) { if (out.indexOf(d) < 0) out.push(d); });
    });
    return out.slice(0, 4);
  }

  /* ---------- ready-made ---------- */
  function sample(draws, draw) { // the page's own starting post
    var rows = Feed.back(draws, draw, 2), parts = [{ f: 'kind' }, ' draw\n', { f: 'date' }, '\n\n', { f: 'size' }, draw.size === 1 ? ' invitation' : ' invitations', '\nLowest score invited: ', { f: 'crs' }];
    if (rows[1]) {
      var year = rows[1].date.slice(0, 4) === draw.date.slice(0, 4);
      parts.push('\n', { f: 'diff' }, ' from ', { f: 'crs', k: 1 }, ' on ', { f: 'date', k: 1, s: year ? 'day' : 'long' }, '\n', { f: 'gap' }, ' since the last ', { f: 'kind', s: 'short' }, ' draw');
    }
    return build(parts);
  }
  function lastFive(draws, draw) {
    var parts = []; Feed.back(draws, draw, DEEP).forEach(function (d, k) { parts.push(k ? '\n' : '', { f: 'date', k: k, s: 'short' }, ': ', { f: 'size', k: k }, ' invited, lowest score ', { f: 'crs', k: k }); });
    return build(parts);
  }

  var api = { HOLE: HOLE, NONE: NONE, NAMES: NAMES, value: value, label: label, build: build, slice: slice, splice: splice, follow: follow, key: key, apart: apart, show: show, matches: matches, typed: typed, offers: offers, mentioned: mentioned, sample: sample, lastFive: lastFive };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Pieces = api;
})(this);
