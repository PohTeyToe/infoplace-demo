const test = require('node:test'), assert = require('node:assert');
const Feed = require('../js/feed.js'), P = require('../js/pieces.js'), saved = require('../data/saved-copy.js');
const draws = Feed.parseFeed(saved), copy = () => JSON.parse(JSON.stringify(saved));

test('feed quirks', () => {
  assert.deepEqual(Feed.tieBreak('July 3rd 2026 at 21:35:13 UTC'), { date: '2026-07-03', time: '21:35:13', zone: 'UTC' });
  assert.deepEqual(Feed.tieBreak(' April 13, 2026  at 3:10:05 UTC'), { date: '2026-04-13', time: '03:10:05', zone: 'UTC' });
  assert.equal(Feed.tieBreak('November 30, 2026 at 12:15:00 AM UTC').time, '00:15:00'); assert.equal(Feed.tieBreak('November 30, 2026 at 12:15:00 PM UTC').time, '12:15:00');
  assert.equal(Feed.tieBreak('June 22, 2021 at 20:19:59 PM UTC').time, '20:19:59'); assert.equal(Feed.tieBreak('July 15, 2026 at 13:57:33').zone, '');
  assert.equal(Feed.tieBreak('October 7 at 16:38:21 UTC'), null);
  assert.equal(Feed.kindOf('Veterinary occupations, 2027-Version 1').name, 'Veterinary occupations');
  assert.throws(() => Feed.parseFeed({ rounds: [] })); assert.throws(() => Feed.parseFeed({}));
  const bad = copy(); bad.rounds.push({ drawNumber: '999', drawDate: 'soon', drawSize: 'TBD', drawCRS: '-' });
  assert.equal(Feed.parseFeed(bad).length, 462); assert.equal(Feed.parseFeed(bad).holes[0].id, '999'); // reported, not hidden
});

test('nothing is compared across a row that could not be read', () => {
  const raw = copy(), row = raw.rounds.find(r => r.drawNumber === '449'); row.drawCRS = 'TBC';
  const check = d => { const cec = d.find(x => x.id === '458'); for (const p of [{ f: 'diff' }, { f: 'gap' }, { f: 'crs', k: 1 }]) assert.equal(P.value(d, cec, p), null); assert.equal(P.value(d, cec, { f: 'crs' }).text, '550'); };
  check(Feed.parseFeed(raw));
  raw.rounds.splice(raw.rounds.indexOf(row), 1); check(Feed.parseFeed(raw)); // gone altogether: the missing number gives it away
});

test('a draw kept from an older read of the feed gives the same post', () => {
  const again = Feed.parseFeed(copy());
  for (const d of draws) assert.equal(P.show(again, d, P.sample(again, d)).text, P.show(draws, d, P.sample(draws, d)).text);
});
