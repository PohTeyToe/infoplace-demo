// Every button, in every state the page can be in, must do something you can see, copy or save.
const { test, before, after } = require('node:test'), assert = require('node:assert'), { start, wait } = require('./chrome.js'), saved = require('../data/saved-copy.js');
let chrome; before(async () => { chrome = await start(); }); after(() => chrome.stop());
const live = p => p.until(() => /^Live/.test(document.getElementById('source').textContent));
const OLD = 'CEC draw October 15, 2026: 2,500 invited, cut-off 519.\nYou have 60 days to apply.';
const begin = async (p, text) => { await p.press('#go'); await p.paste(text); };

const look = p => p.run(async () => { const c = document.querySelector('main').cloneNode(true); c.querySelectorAll('i').forEach(e => e.remove()); return [c.innerHTML, [...document.querySelectorAll('input')].map(i => i.checked).join(), document.body.className, document.getElementById('post').innerText, window.copied, window.saved || 0].join('\n'); });
const STATES = {
  'as it opens': [async () => {}, '#go, #pause, #copy, #save, .chip, #kinds button, #rows tr:nth-child(-n+3) button, .slip'],
  'writing': [async p => { await p.end(); await p.type(' and 550'); }, '#go, #pause, #undo, #ask button, #copy, #save, .chip'],
  'asking which draw': [async p => { await begin(p, OLD); }, '#ask button, #undo, #go, #pause, #rows tr:nth-child(-n+3) button, #kinds button'],
  'checking the plain matches': [async p => { await begin(p, OLD); await p.press('#ask button'); }, '#ask button, .list input, .list label span'],
  'one unclear match': [async p => { await begin(p, OLD); await p.press('#ask button'); await p.press('#ask .big'); }, '#note button'],
  'after moving on': [async p => { await begin(p, OLD); await p.press('#ask button'); await p.press('#ask .big'); await p.press('#note .tie'); await p.press('#go'); }, '#ask button, #go, #pause, #copy'],
  'a piece is open': [async p => { await p.press('.piece', 1); }, '#note button']
};
module.exports = part => { for (const [name, [arrange, sel]] of Object.entries(STATES).filter((_, i) => i % 2 === part)) test('every control works: ' + name, async () => {
  const fresh = async () => { const p = await chrome.open({ feed: async () => saved }); await live(p); await p.ownClipboard(); await p.run(() => { const b = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function () { window.saved = 1; return b.apply(this, arguments); }; }); await arrange(p); await p.run(() => { window.copied = ''; }); return p; };
  let p = await fresh(); const count = await p.run(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent !== null && !e.disabled).length, sel); assert.ok(count > 0); await p.close(); const dead = [];
  for (let i = 0; i < count; i += 4) await Promise.all([0, 1, 2, 3].filter(k => i + k < count).map(async k => { // four pages side by side
    const q = await fresh(); try {
      const what = await q.run((s, n) => { const e = [...document.querySelectorAll(s)].filter(x => x.offsetParent !== null && !x.disabled)[n]; e.dataset.test = 1; return e.textContent.trim().slice(0, 40) || e.tagName; }, sel, i + k);
      const was = await look(q); await q.press('[data-test]'); await wait(150); const now = await look(q), chosen = await q.run(() => !!document.querySelector('[data-test][aria-pressed=true], tr.on [data-test]'));
      if (was === now && !chosen) dead.push(what); if (q.errors.length) dead.push(what + ' threw ' + q.errors[0]);
    } finally { await q.close(); }
  }));
  assert.deepEqual(dead, []);
}); };
