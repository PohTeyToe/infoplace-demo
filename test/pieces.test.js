const test = require('node:test'), assert = require('node:assert');
const Feed = require('../js/feed.js'), P = require('../js/pieces.js'), saved = require('../data/saved-copy.js');
const draws = Feed.parseFeed(saved), byId = id => draws.find(d => d.id === id);
const MONTHS = 'January February March April May June July August September October November December'.split(' ');

// What each piece must say, worked out from the feed's own text and nothing from js/.
const KIND = new Map(draws.map(d => [d.id, d.kind])), CHAIN = {}; saved.rounds.forEach(r => (CHAIN[KIND.get(r.drawNumber)] ||= []).push(r));
const AT = {}; Object.values(CHAIN).forEach(c => c.forEach((r, i) => { AT[r.drawNumber] = i; }));
function expected(draw, p) {
  const chain = CHAIN[draw.kind], at = AT[draw.id] + (p.k || 0), r = chain[at], b = chain[at + 1];
  if (!r) return null;
  switch (p.f) {
    case 'size': return Number(r.drawSize.replace(/,/g, '')).toLocaleString('en-US');
    case 'crs': return r.drawCRS;
    case 'id': return r.drawNumber;
    case 'date': { const [m, d, y] = r.drawDateFull.replace(',', '').split(' '), s = m.slice(0, 3); return { short: `${s} ${d}`, shortyear: `${s} ${d}, ${y}`, day: `${m} ${d}` }[p.s] || `${m} ${d}, ${y}`; }
    case 'tie': { const m = /([A-Z][a-z]+) (\d+)\D*?(\d{4})\D+(\d+):(\d\d):(\d\d)(?: ([AP])M)?( UTC)?/.exec(r.drawCutOff || ''); return m && MONTHS.includes(m[1]) ? `${m[1]} ${Number(m[2])}, ${m[3]} at ${String(m[7] && m[4] <= 12 ? m[4] % 12 + (m[7] === 'P' ? 12 : 0) : Number(m[4])).padStart(2, '0')}:${m[5]}:${m[6]}${m[8] || ''}` : null; }
    case 'diff': { if (!b) return null; const n = r.drawCRS - b.drawCRS; return n ? `${n > 0 ? 'up' : 'down'} ${Math.abs(n)} point${Math.abs(n) === 1 ? '' : 's'}` : 'no change'; }
    case 'gap': { if (!b) return null; const n = Math.round((new Date(r.drawDate) - new Date(b.drawDate)) / 864e5); return `${n} day${n === 1 ? '' : 's'}`; }
    case 'kind': return p.s === 'short' ? draw.short : draw.name;
  }
}
const ALL = []; for (const f of ['size', 'crs', 'id', 'tie', 'diff', 'gap']) for (let k = 0; k < 5; k++) ALL.push({ f, k });
for (const s of ['long', 'day', 'short', 'shortyear']) for (let k = 0; k < 5; k++) ALL.push({ f: 'date', k, s });
ALL.push({ f: 'kind' }, { f: 'kind', s: 'short' });

test('every piece, for every draw, says exactly what the feed says', () => {
  let n = 0;
  for (const d of draws) for (const p of ALL) { const v = P.value(draws, d, p); assert.equal(v && v.text, expected(d, p), `#${d.id} ${JSON.stringify(p)}`); n++; }
  assert.ok(n > 20000);
});

let seed = 5; const rnd = n => (seed = (seed * 48271) % 2147483647) % n, any = a => a[rnd(a.length)];
const WORDS = ['519', '6,000 ', 'webinar ', 'December 9, 2026', '\n', 'not ', '📈', 'a', '. ', '  ', 'CRS ', '\uFFFC', 'é'];

test('10,000 random edits: pieces always equal the feed, typed words are never changed or ticked', () => {
  let doc = P.sample(draws, draws[0]), draw = draws[0]; const past = [];
  for (let i = 0; i < 10000; i++) {
    const before = doc, typedBefore = doc.text;
    if (rnd(5) === 0) { draw = any(draws); assert.equal(doc.text, typedBefore); } // another draw touches nothing in the post
    else if (rnd(6) === 0 && past.length) doc = past.pop();
    else {
      past.push(doc); const a = rnd(doc.text.length + 1), b = Math.min(doc.text.length, a + (rnd(3) ? 0 : rnd(30))), put = rnd(3) ? P.build([any(WORDS)]) : rnd(9) ? P.build([any(ALL)]) : P.lastFive(draws, draw);
      doc = P.splice(doc, a, b, put);
      assert.equal(doc.text.slice(0, a), before.text.slice(0, a)); assert.equal(doc.text.slice(a + put.text.length), before.text.slice(b));
      if (doc.text.length > 900) doc = P.slice(doc, 0, 300);
    }
    assert.equal(doc.text.split(P.HOLE).length - 1, doc.pieces.length);
    if (i % 5) continue;
    const said = P.show(draws, draw, doc), words = doc.text.split(P.HOLE); let at = 0;
    words.forEach((w, n) => { // the post is the typed words, untouched, with the feed's values between them
      assert.equal(said.text.slice(at, at + w.length), w); at += w.length;
      if (n === doc.pieces.length) return;
      const want = expected(draw, doc.pieces[n]) || P.NONE, got = said.text.slice(at, at + want.length); assert.equal(got.toLowerCase(), want.toLowerCase()); at += want.length;
    });
    assert.equal(at, said.text.length);
  }
});

test('offers: only pieces with exactly the typed value, and every one of them', () => {
  const at = (id, s) => P.offers(draws, byId(id), P.typed(s)[0]).map(p => P.label(draws, byId(id), p));
  assert.deepEqual(at('449', '519'), ['lowest score, Oct 15', 'lowest score, Sep 15']);
  assert.deepEqual(at('446', '2,000'), ['invitations, Sep 29', 'invitations, Sep 15', 'invitations, Sep 1']);
  assert.deepEqual(at('458', 'September 21, 2026 at 19:00:47 UTC'), ['tie-break, Oct 15']);
  assert.deepEqual(at('458', '#458'), ['draw number, Dec 9']);
  assert.deepEqual(at('458', '16 days'), [], 'the gap of an older draw is a coincidence');
  for (const s of ['$519', '519%', '51', '5190', '519.5', '18:00', 'down 9 points', 'up 2 points', '17 days', 'October 15, 2025', 'October 16', '519th', 'v519', '30 days', 'September 21, 2026 at 19:00:48 UTC']) assert.deepEqual(at('449', s), [], s);
  for (const d of draws.slice(0, 150)) for (const p of ALL) {
    if (p.f === 'kind' || (p.k && /diff|gap/.test(p.f))) continue; const v = P.value(draws, d, p); if (!v || v.text === 'no change') continue;
    const t = P.typed(v.text); assert.equal(t.length, 1, v.text); assert.equal(t[0].raw, v.text);
    const got = P.offers(draws, d, t[0]); assert.ok(got.some(o => o.f === p.f && o.k === p.k), `#${d.id} ${v.text}`);
    for (const o of got) assert.equal(P.value(draws, d, o).text, v.text);
  }
});

test('typed numbers are found; phone numbers and links are left out', () => {
  assert.deepEqual(P.typed('Call (519) 555-0142 or 519-555-0142, www.example.ca/550, a5@b.ca').map(t => t.raw), []);
  assert.deepEqual(P.typed('Nov 23: CRS 519, 2,500 ITAs on Oct. 15th at 6:30, up 1 point, 16 days, #449').map(t => t.raw), ['Nov 23', '519', '2,500', 'Oct. 15th', '6:30', 'up 1 point', '16 days', '#449']);
  const t = Date.now(); P.typed('519 2,500 October 15 '.repeat(4000)); assert.ok(Date.now() - t < 1500);
});

test('asking which draw: only draws whose own date or number is written', () => {
  assert.deepEqual(P.mentioned(draws, 'On October 15, 2026, 2,500 invited. Up from September 29. Webinar November 3.').map(d => d.id), ['449', '446']);
  assert.deepEqual(P.mentioned(draws, 'Draw 458 and #457. Also 456 people.').map(d => d.id), ['458', '457']);
  assert.deepEqual(P.mentioned(draws, 'CRS 519, 2,500 invited'), []);
});

test('a piece is never copied joined to a digit or a letter', () => {
  const D = byId('458'), say = (...parts) => { const a = P.apart(P.build(parts), 0); return P.show(draws, D, a.doc).text; }, crs = { f: 'crs' }, size = { f: 'size' };
  assert.equal(say('was ', crs, '0'), 'was 550 0'); assert.equal(say(size, '7'), '6,000 7'); assert.equal(say('1,', crs), '1, 550'); assert.equal(say(crs, '.5'), '550 .5');
  assert.equal(say(crs, size), '550 6,000'); assert.equal(say(crs, '. Next'), '550. Next'); assert.equal(say('(', crs, '), #', { f: 'id' }), '(550), #458');
  assert.equal(P.apart(P.build(['a', crs, '0']), 3).caret, 5);
});

test('a table copied one cell to a line: the row it belongs to is offered first', () => {
  const rows = ['449', '446', '443', '439', '436'].map(byId), cells = []; rows.forEach(d => cells.push(d.id, Feed.sayDate(d.date), d.name, Feed.commas(d.size), String(d.crs)));
  for (const text of [cells.join('\n\n'), cells.join('\n'), rows.map(d => [Feed.sayDate(d.date, 'short'), Feed.commas(d.size), d.crs].join(' | ')).join('\n')]) {
    let doc = P.build(['Our last five\n\n' + text]), m = P.matches(draws, rows[0], doc);
    m.one.slice().reverse().forEach(x => { doc = P.splice(doc, x.t.start, x.t.end, P.build([x.p])); });
    for (;;) { m = P.matches(draws, rows[0], doc); assert.equal(m.one.length, 0); if (!m.many.length) break; const x = m.many[0]; doc = P.splice(doc, x.t.start, x.t.end, P.build([x.list[0]])); }
    const later = byId('458'); // moved on: every row must still be one row of the feed
    const said = P.show(draws, later, doc).text, want = Feed.back(draws, later, 5);
    for (const d of want) assert.match(said.replace(/\s+/g, ' '), new RegExp(`${Feed.sayDate(d.date, /Our last five\n\n\d/.test(text) || text.includes(d.name) ? 'long' : 'short')}[^A-Z]*(?:${d.name}\\s*)?${Feed.commas(d.size)}\\D+${d.crs}`));
  }
});

test('one long unbroken paste is quick', () => { for (const s of ['x'.repeat(60000), 'a@'.repeat(30000), '1,'.repeat(30000), 'a.b'.repeat(20000), '5'.repeat(60000)]) { const t = Date.now(); P.matches(draws, draws[0], P.build([s])); assert.ok(Date.now() - t < 1000, s.slice(0, 6) + ' took ' + (Date.now() - t)); } });

test('a typed number stays the same one through any edit, tie or undo around it', () => {
  for (let round = 0; round < 300; round++) {
    let doc = P.build(['On October 15, 2026 we met. CRS 519, then 2,500 more. ', { f: 'crs' }, ' and 550 again.\nOctober 15, 2026']); const past = [], t = any(P.typed(doc.text)), k = P.key(doc, t), id = doc.ids[t.start];
    for (let i = 0; i < 40; i++) {
      const at = doc.ids.indexOf(id), end = at + t.raw.length; past.push(doc);
      if (!rnd(5)) { doc = past.splice(rnd(past.length))[0]; } // undo, any number of steps
      else { const before = rnd(2), a = before ? rnd(at + 1) : end + rnd(doc.text.length - end + 1), b = before ? a + rnd(at - a + 1) : a + rnd(doc.text.length - a + 1), put = P.build([any([' x ', ' 519 ', '\n', { f: 'size' }, ' '])]);
        doc = rnd(3) ? P.apart(P.splice(doc, a, b, put), a).doc : P.follow(doc, { text: doc.text.slice(0, a) + ' q ' + doc.text.slice(a), pieces: doc.pieces }); }
      assert.equal(doc.ids.length, doc.text.length); assert.equal(new Set(doc.ids).size, doc.ids.length); const now = doc.ids.indexOf(id); assert.ok(now >= 0); assert.equal(doc.text.slice(now, now + t.raw.length), t.raw);
      const same = P.typed(doc.text).filter(x => P.key(doc, x) === k); assert.ok(same.length <= 1); if (same[0]) assert.equal(same[0].start, now);
    }
  }
});

test('which dates start unticked: alone in a sentence, never in a table, a label or beside a draw\u2019s numbers', () => {
  const lone = (text, id = '449') => P.matches(draws, byId(id), P.build([text])).one.filter(m => m.lone).map(m => m.t.raw);
  assert.deepEqual(lone('Our webinar is on October 15, 2026.\nCEC draw 449 on October 15, 2026.'), ['October 15, 2026']);
  assert.equal(P.matches(draws, byId('449'), P.build(['Our webinar is on October 15, 2026.\nCEC draw 449 on October 15, 2026.'])).one[0].lone, true);
  for (const s of ['October 15, 2026', 'Date: October 15, 2026\nInvitations: 2,500', 'CEC draw, October 15, 2026\n2,500 invited', 'On October 15, 2026, IRCC invited 2,500 people', '449\n\nOctober 15, 2026\n\n2,500\n\n519', 'Oct 15 | 2,500 | 519', '📅 October 15, 2026']) assert.deepEqual(lone(s), [], s);
});
