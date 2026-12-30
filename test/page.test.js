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

// What is on screen, what would be copied and what would be saved must all be one draw's current numbers.
async function agree(p, crs, diff) {
  assert.match(await p.text('tr.on'), new RegExp('\\b' + crs + '\\b')); assert.match(await p.post(), new RegExp('\\[' + crs + '\\]')); assert.match(await p.post(), new RegExp('\\[' + diff + ' points\\]', 'i'));
  assert.match(await p.run(() => document.getElementById('pic').getAttribute('aria-label')), new RegExp('lowest score, ' + crs + '\\.')); assert.match(await p.text('#tape'), new RegExp(crs + ' − '));
  const drawn = await p.run(async () => { const real = Picture.draw; let seen; Picture.draw = function (c, s, r) { if (s === 1) seen = r[0].crs; return real.apply(this, arguments); }; document.getElementById('save').click(); await new Promise(r => setTimeout(r, 150)); Picture.draw = real; return seen; }); assert.equal(String(drawn), String(crs));
  await p.press('#copy'); await wait(80); const c = await p.clip(); assert.match(c, new RegExp('\\b' + crs + '\\b')); assert.match(c, new RegExp(diff + ' points', 'i'));
}
on('a corrected score 2.1 seconds in, during the opening, reaches everything', { motion: true, feed: async () => { await wait(2100); return to551(); } }, async p => {
  await live(p); await p.wait(500); assert.doesNotMatch(await p.post(), /\[550\]/); await p.run(() => document.getElementById('post').focus()); await agree(p, 551, 'up 32');
});
let deliver; const later = new Promise(r => { deliver = r; });
on('the same in mid-film, and left alone until it ends, on a phone', { motion: 'fast', phone: true, feed: async () => { await later; return to551(); } }, async p => {
  await p.until(() => /Provincial/.test(document.getElementById('post').innerText)); deliver(); await live(p); await p.until(() => document.getElementById('pause').textContent === 'Play again'); assert.equal(await p.run(() => document.body.className), ''); await agree(p, 551, 'up 32');
});
on('a correction while a note is open closes it, and removal still works', { feed: async () => { await wait(1500); return to551(); } }, async p => {
  await p.press('.piece', 3); assert.equal(await p.run(() => document.getElementById('note').hidden), false); await live(p); assert.equal(await p.run(() => document.getElementById('note').hidden), true);
  await p.press('.piece', 3); await p.press('#note button'); assert.doesNotMatch(await p.post(), /\[551\]/); await p.press('#undo'); await agree(p, 551, 'up 32');
});
on('a correction reaches a post someone is writing', { feed: async () => { await wait(1500); return to551(); } }, async p => { await p.end(); await p.type(' Mine.'); await live(p); await agree(p, 551, 'up 32'); assert.match(await p.post(), /Mine\.$/); });

on('paste a post, tie it, move it', {}, async p => {
  await begin(p, OLD); assert.match(await p.text('#ask'), /Which draw/); await p.press('#ask button'); // Oct 15, CEC
  assert.equal(await p.run(() => document.querySelectorAll('.list label').length), 2); assert.match(await p.text('.list'), /CEC draw October 15, 2026: 2,500 [^]*date, Oct 15[^]*2,500[^]*invitations, Oct 15/);
  await p.press('#ask .big'); assert.match(await p.text('#note'), /519[^]*Oct 15, like the piece beside it[^]*Sep 15/);
  assert.equal(await p.run(() => document.activeElement.id), 'note', 'no answer is preselected'); await p.press('#note .tie');
  assert.equal(await p.post(), 'CEC draw [October 15, 2026]: [2,500] invited, cut-off [519].\nYou have 60 days to apply.');
  assert.match(await p.text('#go'), /December 9/); await p.press('#go'); assert.equal(await p.post(), 'CEC draw [December 9, 2026]: [6,000] invited, cut-off [550].\nYou have 60 days to apply.');
  assert.match(await p.text('#ask'), /Reread it/); await p.press('#copy'); await wait(80); assert.match(await p.text('#copy'), /Reread/); await p.press('#ask .plain'); assert.equal(await p.run(() => document.getElementById('ask').hidden), true);
});
on('a web table pasted one cell to a line: first answers put every number in its own row', { phone: true }, async p => {
  const five = Feed.back(draws, byId('449'), 5), cell = '\n\n\t\n\n', table = five.map(d => [d.id, Feed.sayDate(d.date), d.name, Feed.commas(d.size), d.crs].join(cell)).join('\n\n\n');
  await begin(p, 'Recent draws\n\nDraw' + cell + 'Date' + cell + 'Program' + cell + 'Invitations' + cell + 'Lowest score\n\n\n' + table); await p.press('#ask button', 0); let taps = 2;
  await p.press('#ask .big'); taps++; while (await p.run(() => !document.getElementById('note').hidden)) { await p.press('#note .tie'); taps++; await wait(30); }
  const rowsOf = async () => (await p.post()).split('Lowest score')[1].replace(/\s+/g, ' ').trim().replace(/Canadian Experience Class /g, '');
  const want = id => Feed.back(draws, byId(id), 5).map(d => `[${d.id}] [${Feed.sayDate(d.date)}] [${Feed.commas(d.size)}] [${d.crs}]`).join(' ');
  assert.equal(await rowsOf(), want('449')); assert.ok(taps <= 9, taps + ' taps'); await p.press('#go'); assert.equal(await rowsOf(), want('458'));
});
on('plain text from elsewhere is never a piece; a copied piece is one while it still says the same', {}, async p => {
  await begin(p); await p.press('.chip', 0); assert.equal(await p.post(), '[550]'); await p.key('a', 2); await p.key('c', 2); await wait(80); assert.equal(await p.clip(), '550');
  await p.end(); await p.type(' and '); await p.key('v', 2); assert.equal(await p.post(), '[550] and [550]');
  await p.press('tr[data-id="449"]'); await p.end(); await p.type(' then '); await p.key('v', 2); assert.equal(await p.post(), '[519] and [519] then 550'); // it said 550 when it was copied
  await p.press('tr[data-id="458"]'); await p.clip('550'); await p.end(); await p.type(' or '); await p.key('v', 2); assert.match(await p.post(), /or 550$/);
});
on('a typed digit cannot join a ticked number', {}, async p => {
  await begin(p); await p.type('Lowest '); await p.press('.chip', 0); await p.type('0'); await p.press('.chip', 1); await p.type('7'); assert.equal(await p.post(), 'Lowest [550] 0 [6,000] 7'); await p.press('#copy'); await wait(80); assert.equal(await p.clip(), 'Lowest 550 0 6,000 7');
});
on('a new draw while the tab is open is announced, and used only when asked', { feed: (() => { let n = 0; return async () => n++ ? arrives() : rows(); })() }, async p => {
  await live(p); await p.end(); await p.type(' Mine.'); const mine = await p.post();
  await p.run(() => { const now = Date.now; Date.now = () => now() + 1e6; document.dispatchEvent(new Event('visibilitychange')); }); await p.until(() => !document.getElementById('news').hidden);
  assert.match(await p.text('#news'), /New draw: CEC, December 29/); assert.match(await p.run(() => document.title), /New draw/); assert.equal(await p.post(), mine);
  await p.press('#news button'); assert.match(await p.post(), /\[December 29, 2026\][^]*\[541\][^]*\[Down 9 points\][^]*Mine\.$/); assert.equal(await p.run(() => document.getElementById('news').hidden), true); assert.doesNotMatch(await p.run(() => document.title), /New/);
});
on('no live feed: it looks different, says so, and recovers', { phone: true, feed: (() => { let n = 0; return async () => n++ ? to551() : null; })() }, async p => {
  await p.until(() => document.body.classList.contains('stale')); assert.match(await p.text('#say'), /isn’t answering[^]*saved December/); assert.match(await p.text('#source'), /copy saved December 30, 2026/);
  await p.press('#copy'); await wait(80); assert.match(await p.text('#copy'), /older rows/); await p.press('#retry'); await live(p); assert.equal(await p.run(() => document.body.classList.contains('stale')), false); await agree(p, 551, 'up 32');
});
on('Paste your own post reads the clipboard by itself where the browser lets it', {}, async p => { await live(p); await p.clip(OLD); await p.press('#go'); await p.until(() => /2,500 invited/.test(document.getElementById('post').innerText)); assert.match(await p.text('#ask'), /Which draw/); });
