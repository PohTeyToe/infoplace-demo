/* Reads the government's Express Entry feed into plain numbers.
   Works in the browser and in Node, no build step. */
(function (root) {
  'use strict';

  var FEED_URL = 'https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  // The feed renames the same kind of draw from year to year. One list decides what counts as "the same kind".
  var KINDS = [
    { key: 'cec', test: /canadian experience class/i, name: 'Canadian Experience Class', short: 'CEC', color: '#2346d8' },
    { key: 'pnp', test: /provincial nominee/i, name: 'Provincial Nominee Program', short: 'PNP', color: '#a3177c' },
    { key: 'french', test: /french/i, name: 'French-language proficiency', short: 'French', color: '#00757a' },
    { key: 'health', test: /health/i, name: 'Healthcare and social services', short: 'Healthcare', color: '#b8440b' },
    { key: 'stem', test: /\bstem\b/i, name: 'STEM occupations', short: 'STEM', color: '#6a35d4' },
    { key: 'trades', test: /^trades? occupations/i, name: 'Trades occupations', short: 'Trades', color: '#8a5200' },
    { key: 'transport', test: /transport/i, name: 'Transport occupations', short: 'Transport', color: '#0b679c' },
    { key: 'physicians', test: /physician/i, name: 'Physicians with Canadian work experience', short: 'Physicians', color: '#94234a' },
    { key: 'managers', test: /senior manager/i, name: 'Senior managers with Canadian work experience', short: 'Senior managers', color: '#475a00' },
    { key: 'researchers', test: /researcher/i, name: 'Researchers with Canadian work experience', short: 'Researchers', color: '#1b7040' },
    { key: 'military', test: /military/i, name: 'Skilled military recruits', short: 'Military', color: '#3e5568' },
    { key: 'education', test: /education/i, name: 'Education occupations', short: 'Education', color: '#7b3aa8' },
    { key: 'agriculture', test: /agricultur/i, name: 'Agriculture and agri-food', short: 'Agriculture', color: '#4c6a10' },
    { key: 'fst', test: /federal skilled trades/i, name: 'Federal Skilled Trades', short: 'FST', color: '#8a5200' },
    { key: 'fsw', test: /federal skilled worker/i, name: 'Federal Skilled Worker', short: 'FSW', color: '#0b679c' },
    { key: 'general', test: /^(general|no program specified)$/i, name: 'All programs', short: 'All programs', color: '#364152' }
  ];

  function num(s) {
    var t = String(s == null ? '' : s).replace(/[,\s\u00a0\u202f]/g, '');
    return /^\d+$/.test(t) ? Number(t) : null;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // "August 08, 2026 at 17:04:31 UTC", "July 3rd 2026 at 21:35:13 UTC", "April 13, 2026  at 23:10:05 UTC"...
  function tieBreak(s) {
    var m = /^\s*([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?[.,]?\s*(\d{4}),?\s+(?:at\s+)?(\d{1,2}):(\d\d):(\d\d)(?:\s*([AP])M\b)?\s*(UTC)?/i.exec(s || '');
    if (!m) return null;
    var month = MONTHS.findIndex(function (x) { return x.toLowerCase() === m[1].toLowerCase(); });
    if (month < 0) return null;
    var h = Number(m[4]);
    if (m[7] && h <= 12) h = h % 12 + (/p/i.test(m[7]) ? 12 : 0); // 12:15 AM is 00:15
    return { date: m[3] + '-' + pad(month + 1) + '-' + pad(Number(m[2])), time: pad(h) + ':' + m[5] + ':' + m[6], zone: m[8] ? 'UTC' : '' }; // a few rows don't say UTC, so neither do we
  }

  function longDate(s) {
    var m = /^\s*([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?[.,]?\s*(\d{4})/.exec(s || '');
    if (!m) return null;
    var month = MONTHS.findIndex(function (x) { return x.toLowerCase() === m[1].toLowerCase(); });
    return month < 0 ? null : m[3] + '-' + pad(month + 1) + '-' + pad(Number(m[2]));
  }

  function kindOf(name) {
    var clean = String(name || '').trim();
    for (var i = 0; i < KINDS.length; i++) if (KINDS[i].test.test(clean)) return KINDS[i];
    // A category the government invents later still works, under its own name.
    var plain = clean.replace(/,?\s*(\d{4}-)?\(?version\s*\d+\)?/i, '').trim() || 'Unnamed draw';
    return { key: 'x:' + plain.toLowerCase(), name: plain, short: plain, color: '#364152' };
  }

  function order(id) { return parseFloat(id) + (/b$/i.test(id) ? 0.5 : 0); }

  function parseFeed(json) {
    var rounds = json && json.rounds;
    if (!Array.isArray(rounds)) throw new Error('The feed has no rounds in it');
    var draws = [], unread = [];
    rounds.forEach(function (r) {
      var date = /^\d{4}-\d\d-\d\d$/.test(r.drawDate || '') ? r.drawDate : longDate(r.drawDateFull || r.drawDate);
      var size = num(r.drawSize), crs = num(r.drawCRS), id = String(r.drawNumber || '').trim();
      var kind = kindOf(r.drawName);
      if (!date || size === null || crs === null || !/^\d+[a-z]?$/i.test(id)) return void unread.push({ id: id, kind: r.drawName ? kind.key : '' }); // never guess at a broken row
      var version = /version\s*(\d+)/i.exec(r.drawName || '');
      draws.push({
        id: id, date: date, size: size, crs: crs, feedName: String(r.drawName || '').trim(),
        kind: kind.key, name: kind.name, short: kind.short, color: kind.color, version: version ? version[1] : '',
        tie: tieBreak(r.drawCutOff)
      });
    });
    if (draws.length < 100) throw new Error('The feed looks cut short');
    draws.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : order(b.id) - order(a.id); });
    // Draws are numbered in a row, so a missing number is a row we could not read. Nothing is compared across one.
    var have = {}, top = 0;
    draws.forEach(function (d) { have[parseInt(d.id, 10)] = 1; top = Math.max(top, parseInt(d.id, 10)); });
    draws.holes = unread.map(function (u) { return { n: parseInt(u.id, 10) || Infinity, id: u.id, kind: u.kind }; });
    for (var n = 1; n < top; n++) if (!have[n] && !draws.holes.some(function (h) { return h.n === n; })) draws.holes.push({ n: n, id: String(n), kind: '' });
    return draws;
  }

  // A draw is found by its number, never by which copy of the feed it came from: the live feed can replace the list at any moment.
  function place(draws, draw) { return draws.findIndex(function (d) { return d.id === draw.id; }); }

  // The draw, then the ones of the same kind before it. Stops at a row that couldn't be read, so nothing is compared across a hole.
  function back(draws, draw, count) {
    var out = [draw], last = draw;
    for (var i = place(draws, draw) + 1; i > 0 && i < draws.length && out.length < count; i++) {
      var d = draws[i]; if (d.kind !== draw.kind) continue;
      if (draws.holes.some(function (h) { return h.n < parseInt(last.id, 10) && h.n > parseInt(d.id, 10) && (!h.kind || h.kind === draw.kind); })) break;
      out.push(d); last = d;
    }
    return out;
  }

  function days(a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5); }

  function commas(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function sayDate(iso, style) {
    var p = iso.split('-'), m = MONTHS[Number(p[1]) - 1], d = Number(p[2]);
    if (style === 'short') return m.slice(0, 3) + ' ' + d;
    if (style === 'day') return m + ' ' + d;
    if (style === 'shortyear') return m.slice(0, 3) + ' ' + d + ', ' + p[0];
    return m + ' ' + d + ', ' + p[0];
  }

  // Trimmed copy for when the feed can't be reached: same field names, fewer of them.
  function trim(json) {
    var keep = ['drawNumber', 'drawDate', 'drawDateFull', 'drawName', 'drawSize', 'drawCRS', 'drawCutOff'];
    return { rounds: json.rounds.map(function (r) {
      var o = {};
      keep.forEach(function (k) { if (r[k]) o[k] = r[k]; });
      return o;
    }) };
  }

  var api = { FEED_URL: FEED_URL, MONTHS: MONTHS, KINDS: KINDS, parseFeed: parseFeed, back: back, days: days,
    commas: commas, sayDate: sayDate, trim: trim, tieBreak: tieBreak, kindOf: kindOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Feed = api;
})(this);
