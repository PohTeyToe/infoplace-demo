// Drives a real Chrome with nothing but Node: serves the folder, opens pages, presses keys and buttons.
const { spawn } = require('node:child_process'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
const wait = ms => new Promise(r => setTimeout(r, ms));
const FOUND = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(p => p && fs.existsSync(p));

async function start() {
  if (!FOUND) throw new Error('Chrome not found. Set CHROME to its path.');
  const server = http.createServer((q, s) => { const f = path.join(ROOT, q.url === '/' ? 'index.html' : decodeURI(q.url.split('?')[0])); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); s.end(d); }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + server.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draw-day-')), proc = spawn(FOUND, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--disable-gpu', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => { let s = ''; proc.stderr.on('data', d => { s += d; const m = /ws:\/\/\S+/.exec(s); if (m) ok(m[0]); }); proc.on('exit', () => no(new Error('Chrome stopped: ' + s.slice(-300)))); });
  const ws = new WebSocket(url); await new Promise(r => { ws.onopen = r; });
  let n = 0; const calls = new Map(), heard = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const c = calls.get(d.id); calls.delete(d.id); if (d.error) c[1](new Error(d.error.message)); else c[0](d.result); } else heard.forEach(f => f(d)); };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { calls.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  await send('Browser.grantPermissions', { origin: base, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });

  // feed: a function returning the feed's answer, or null for "no answer". Called for every request.
  async function open({ feed, phone, motion, size = [1366, 900] } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext'); await send('Browser.grantPermissions', { origin: base, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], browserContextId });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const to = (m, p) => send(m, p, sessionId), errors = [];
    heard.push(async d => {
      if (d.sessionId !== sessionId) return;
      if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      if (d.method === 'Fetch.requestPaused') { const a = await feed(), id = d.params.requestId; (a ? to('Fetch.fulfillRequest', { requestId: id, responseCode: 200, responseHeaders: [{ name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(JSON.stringify(a)).toString('base64') }) : to('Fetch.failRequest', { requestId: id, errorReason: 'Failed' })).catch(() => {}); }
    });
    await Promise.all([to('Page.enable'), to('Runtime.enable'), to('Fetch.enable', { patterns: [{ urlPattern: '*canada.ca*' }] }), to('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion ? 'no-preference' : 'reduce' }] }),
      to('Emulation.setDeviceMetricsOverride', phone ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false }), to('Emulation.setFocusEmulationEnabled', { enabled: true })]);
    // 'fast' runs the same opening, frame by frame, without waiting for the clock.
    if (motion === 'fast') await to('Page.addScriptToEvaluateOnNewDocument', { source: 'let t=0;performance.now=()=>t+=25;window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),0);' });
    const page = {
      errors, wait,
      async run(fn, ...args) { const r = await to('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
      async until(fn, ...args) { for (let i = 0; i < 150; i++) { if (await page.run(fn, ...args)) return; await wait(60); } throw new Error('Waited in vain for ' + fn); },
      async leave(during) { // a real switch to another tab of the same window, and back
        await to('Emulation.setFocusEmulationEnabled', { enabled: false }); const other = await send('Target.createTarget', { url: 'about:blank', browserContextId }); await send('Target.activateTarget', { targetId: other.targetId });
        await page.until(() => document.hidden); if (during) await during(); await send('Target.activateTarget', { targetId }); await page.until(() => !document.hidden); await send('Target.closeTarget', { targetId: other.targetId }); await to('Emulation.setFocusEmulationEnabled', { enabled: true }); await wait(80);
      },
      idle: () => wait(60).then(() => page.until(() => !document.querySelector('.stage.busy'))),
      async press(sel, nth = 0) { // a real press in the middle of the thing, which must be what is actually there
        const at = await page.run((sel, nth) => { const e = [...document.querySelectorAll(sel)].filter(x => x.offsetParent !== null)[nth]; if (!e) return 'nothing matches ' + sel + ' ' + nth; e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); const r = e.getClientRects()[0], x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y); return hit && (e.contains(hit) || hit.contains(e)) ? [x, y] : 'covered: ' + sel + ' by ' + (hit && hit.outerHTML.slice(0, 80)); }, sel, nth);
        if (typeof at === 'string') throw new Error(at);
        for (const type of ['mousePressed', 'mouseReleased']) await to('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
      },
      async key(key, mods = 0) { const code = { Backspace: 8, Delete: 46, Enter: 13, End: 35, Home: 36, Tab: 9, Escape: 27, ArrowDown: 40 }[key] || key.toUpperCase().charCodeAt(0), cmd = { c: 'copy', v: 'paste', x: 'cut', a: 'selectAll' }[key]; const e = { key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, windowsVirtualKeyCode: code, modifiers: mods, commands: mods === 2 && cmd ? [cmd] : [] }; if (key === 'Enter') e.text = '\r'; await to('Input.dispatchKeyEvent', { type: 'keyDown', ...e }); await to('Input.dispatchKeyEvent', { type: 'keyUp', ...e }); },
      type: text => to('Input.insertText', { text }),
      async end() { await page.run(() => document.getElementById('post').focus()); await page.key('End', 2); },
      // Chrome has one clipboard for all its pages. Most tests keep their own; the ones about the clipboard use the real one.
      ownClipboard: () => page.run(() => { window.copied = ''; navigator.clipboard.writeText = async t => { window.copied = t; }; navigator.clipboard.readText = async () => ''; }),
      paste: text => page.run(t => { const d = new DataTransfer(); d.setData('text/plain', t); const e = document.getElementById('post'); e.focus(); getSelection().selectAllChildren(e); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, text),
      clip: text => text === undefined ? page.run(() => navigator.clipboard.readText()) : page.run(t => navigator.clipboard.writeText(t), text),
      post: () => page.run(() => [...document.getElementById('post').childNodes].map(x => x.nodeType === 3 ? x.data.replace(/\u200b/g, '') : x.dataset.p ? (x.classList.contains('none') ? '[]' : '[' + x.textContent + ']') : '').join('')),
      text: sel => page.run(s => document.querySelector(s).innerText, sel),
      shot: async file => fs.writeFileSync(file, Buffer.from((await to('Page.captureScreenshot')).data, 'base64')),
      close: () => send('Target.disposeBrowserContext', { browserContextId }).catch(() => {})
    };
    await to('Page.navigate', { url: base + '/' }); await page.until(() => document.readyState === 'complete' && !!document.querySelector('.piece'));
    return page;
  }
  return { open, async stop() { ws.close(); const gone = new Promise(r => proc.once('exit', r)); proc.kill(); await gone; server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } };
}
module.exports = { start, wait };
