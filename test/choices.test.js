// The page as a visitor meets it, in a real Chrome.
const { test, before, after } = require('node:test'), assert = require('node:assert'), { start, wait } = require('./chrome.js'), saved = require('../data/saved-copy.js');
const Feed = require('../js/feed.js'), draws = Feed.parseFeed(saved), byId = id => draws.find(d => d.id === id);
let chrome; before(async () => { chrome = await start(); }); after(() => chrome.stop());
const rows = change => { const j = JSON.parse(JSON.stringify(saved)); if (change) change(j.rounds, id => j.rounds.find(r => r.drawNumber === id)); return j; };
const to551 = () => rows((_, r) => { r('458').drawCRS = '551'; });
const arrives = () => rows((all, r) => all.unshift({ ...r('458'), drawNumber: '462', drawDate: '2026-12-29', drawDateFull: 'December 29, 2026', drawSize: '4,000', drawCRS: '541' }));
const on = (name, opts, fn) => test(name, async () => { const p = await chrome.open({ feed: async () => rows(), ...opts }); try { await fn(p).catch(e => { if (p.errors.length) e.message += '\nThe page threw: ' + p.errors[0]; throw e; }); assert.deepEqual(p.errors, []); } finally { await p.close(); } });
const live = p => p.until(() => /^Live/.test(document.getElementById('source').textContent));
const begin = async (p, text) => { await live(p); await p.clip(''); await p.press('#go'); await p.run(() => document.getElementById('post').focus()); if (text) { await p.clip(text); await p.key('v', 2); await p.until(() => !!document.getElementById('post').innerText.trim()); } };
const OLD = 'CEC draw October 15, 2026: 2,500 invited, cut-off 519.\nYou have 60 days to apply.';

// Once the visitor has said no to a number, nothing the page does turns it back on.
const WEBINAR = 'Our webinar is on October 15, 2026.\nCEC draw 449 on October 15, 2026. Doors open October 15, 2026.\nCut-off 519.', boxes = p => p.run(() => [...document.querySelectorAll('.list input')].map(i => i.checked));
on('no stays no: tab switch, row, edits, undo, reopening, a corrected and a new feed, a move', { phone: true, feed: (() => { let n = 0; return async () => [rows, to551, arrives][Math.min(n++, 2)](); })() }, async p => {
  await begin(p, WEBINAR); await p.press('#ask button'); assert.deepEqual(await boxes(p), [false, true, true, true], 'the webinar date is alone on its line'); await p.press('.list input', 3); // the doors
  const no = [false, true, true, false], still = async why => { assert.deepEqual(await boxes(p), no, why); assert.match(await p.text('#ask .big'), /these 2/, why); }; await still('unticked');
  await p.leave(); await still('back from another tab'); await p.press('tr[data-id="449"]'); await still('the same row again');
  const old = 'Date.now = (n => () => n() + 1e6)(Date.now)'; await p.run(o => { (0, eval)(o); }, old); await p.leave(); await p.until(() => /551/.test(document.getElementById('rows').innerText)); await still('a corrected feed');
  await p.press('#ask .plain'); await p.press('#ask .big'); await still('closed and opened again');
  await p.end(); await p.type(' More words 2,500.'); await p.press('#ask .big'); assert.deepEqual(await boxes(p), [...no, true], 'an edit elsewhere'); await p.press('#undo'); await p.press('#ask .big'); await still('undo');
  await p.run(() => document.getElementById('post').focus()); await p.key('Home', 2); await p.type('Hello. '); await p.press('#ask .big'); await still('typing before it');
  await p.press('#ask .big'); await p.press('#note .plain'); assert.equal(await p.run(() => document.getElementById('ask').hidden), true, 'nothing left to nag about');
  await p.run(o => { (0, eval)(o); }, old); await p.leave(); await p.until(() => !document.getElementById('news').hidden); assert.equal(await p.run(() => document.getElementById('ask').hidden), true, 'a new draw arriving'); assert.equal(await p.run(() => document.getElementById('note').hidden), true);
  await p.press('tr[data-id="458"]'); const moved = 'Hello. Our webinar is on October 15, 2026.\nCEC draw [458] on [December 9, 2026]. Doors open October 15, 2026.\nCut-off 519.'; assert.equal(await p.post(), moved);
  await p.press('#copy'); await wait(80); assert.equal(await p.clip(), moved.replace(/[[\]]/g, ''));
  await p.press('tr[data-id="449"]'); await p.press('#undo'); await p.press('#ask .big'); assert.deepEqual(await boxes(p), no, 'after undoing the tie'); await p.press('#ask .big'); assert.equal(await p.run(() => document.getElementById('note').hidden), true, 'the skipped 519 is not asked again');
});
on('yes to a date that started unticked is remembered too', {}, async p => { await begin(p, WEBINAR); await p.press('#ask button'); await p.press('.list input', 0); await p.leave(); assert.deepEqual(await boxes(p), [true, true, true, true]); });
on('the draw a post is about is asked once', {}, async p => {
  await begin(p, OLD); await p.end(); await p.type(' x'); await p.press('#ask button'); await p.press('#undo'); assert.doesNotMatch(await p.text('#ask'), /Which draw/); await p.leave(); assert.doesNotMatch(await p.text('#ask'), /Which draw/); assert.match(await p.text('tr.on'), /449/);
});
on('Pause stays paused when a corrected feed arrives', { motion: true, feed: async () => { await wait(2600); return to551(); } }, async p => { await p.until(() => document.getElementById('pause').textContent === 'Pause'); await p.press('#pause'); await live(p); await wait(500); assert.notEqual(await p.text('#pause'), 'Pause'); assert.match(await p.post(), /\[551\]/); });
