// UI tests for the annotool-pod Server connect panel (v15).
// Run: node --experimental-require-module tests/ui_test.mjs
// jsdom is installed at /workspace/anno_waker/v4 (npm install jsdom there).
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';
function loadJsdom() {
  const roots = [
    new URL('./package.json', import.meta.url),
    new URL('../package.json', import.meta.url),
    new URL('../../anno_waker/v4/package.json', import.meta.url),
  ];
  for (const u of roots) {
    if (!existsSync(fileURLToPath(u))) continue;
    try { return createRequire(u)('jsdom'); } catch (_) {}
  }
  throw new Error('jsdom not found; cd /workspace/anno_waker/v4 && npm install jsdom && node ui_test.mjs');
}
const { JSDOM } = loadJsdom();
const src = fs.readFileSync(new URL('../js/serversync.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function run(name, waker, opts = {}) {
  const dom = new JSDOM('<body><div id="title"><span id="liveSync"></span></div></body>', { url: 'https://jimtsa80.github.io/annotool-pod/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.localStorage.setItem('annotool.server.mode', 'server');
  if (!opts.noKey) w.localStorage.setItem('annotool.wake.key', opts.wakeKey || 'k'.repeat(24));
  if (opts.wakerUrl) w.localStorage.setItem('annotool.wake.url', opts.wakerUrl);
  if (opts.url) w.localStorage.setItem('annotool.server.url', opts.url);
  const log = [];
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), m = init.method || 'GET';
    if (u.host === 'anno-waker.jimtsa80.workers.dev' || (opts.wakerHost && u.host === opts.wakerHost)) {
      log.push('W ' + m + ' ' + u.pathname);
      return waker(u.pathname, m);
    }
    log.push('S ' + u.host + u.pathname);
    if (u.host.startsWith('newpod1234') && u.pathname === '/health' && !(opts.down)) return new Response(JSON.stringify({ status: 'ready', ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (opts.healthReady && u.pathname === '/health') return new Response(JSON.stringify({ status: 'ready', ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new TypeError('down');
  };
  w.Noty = function () { this.show = () => {}; };
  w.eval(src);
  await sleep(opts.wait || 900);
  const r = { ls: w.localStorage.getItem('annotool.server.url'), wakerLs: w.localStorage.getItem('annotool.wake.url'), log, hint: w.document.getElementById('srvHint') && w.document.getElementById('srvHint').className, state: w.AnnoServer.state(), w };
  return r;
}
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
global.Response = Response;

let ok=0; const t=(n,c)=>{assert.ok(c,n);ok++;console.log('ok  -',n)};
// 1) status already shows replaced pod
{
  const r = await run('s1', (p) => p === '/status' ? J({ state: 'running', pod_id: 'newpod12345', url: 'https://newpod12345-8000.proxy.runpod.net' }) : J({}));
  t('status url adopted + saved', r.ls === 'https://newpod12345-8000.proxy.runpod.net');
  t('health now polled on new pod and goes green', r.state.health === 'green' && r.log.includes('S newpod12345-8000.proxy.runpod.net/health'));
  t('srvUrl input updated', r.w.document.getElementById('srvUrl').value === 'https://newpod12345-8000.proxy.runpod.net');
  t('waker url field defaults on github.io', r.w.document.getElementById('srvWaker').value === 'https://anno-waker.jimtsa80.workers.dev');
  t('connect button is Σύνδεση, 232px-slot fields exist', r.w.document.getElementById('srvConnectBtn').textContent === 'Σύνδεση' && !r.w.document.getElementById('srvWakeBtn'));
}
// 2) stopped -> wake creates new pod
{
  let created = false;
  const r = await run('s2', (p, m) => {
    if (p === '/status') return J({ state: created ? 'starting' : 'stopped', pod_id: created ? 'newpod12345' : '09u3eun0nejfkv', url: created ? 'https://newpod12345-8000.proxy.runpod.net' : 'https://09u3eun0nejfkv-8000.proxy.runpod.net' });
    if (p === '/wake' && m === 'POST') { created = true; return J({ action: 'created', state: 'starting', pod_id: 'newpod12345', url: 'https://newpod12345-8000.proxy.runpod.net' }); }
    return J({});
  }, { wait: 400, down: true });
  t('wake called once, new url saved', r.log.filter(x => x === 'W POST /wake').length === 1 && r.ls === 'https://newpod12345-8000.proxy.runpod.net');
  const b = r.w.document.getElementById("srvModeBtn");
  b && b.click();
  await sleep(1200);
  const txt = r.w.document.getElementById('srvHealthText').textContent;
  console.log('panel text:', JSON.stringify(txt));
  t('panel shows Ξυπνάει ~3 λεπτά, single short line', /Ξυπνάει, περίπου 3 λεπτά/.test(txt) && txt.length <= 48 && !/\n/.test(txt));
  t('old "Ξυπνάω τον server" / "νέο pod" wording is gone', !/Ξυπνάω τον server/.test(txt) && !/νέο pod/.test(txt));
}
// 3) custom/local URL is never overwritten
{
  const r = await run('s3', (p) => p === '/status' ? J({ state: 'running', pod_id: 'newpod12345', url: 'https://newpod12345-8000.proxy.runpod.net' }) : J({}), { url: 'http://127.0.0.1:8765' });
  t('custom URL untouched', r.ls === 'http://127.0.0.1:8765');
}
// 4) garbage url from waker is ignored
{
  const r = await run('s4', (p) => p === '/status' ? J({ state: 'running', pod_id: 'x', url: 'https://evil.example/' }) : J({}));
  t('non-runpod url ignored', r.ls === null || r.ls === 'https://09u3eun0nejfkv-8000.proxy.runpod.net');
}
// 5) waker error (502) does not crash, keeps polling
{
  const r = await run('s5', (p, m) => p === '/status' ? J({ state: 'stopped', pod_id: '09u3eun0nejfkv', url: 'https://09u3eun0nejfkv-8000.proxy.runpod.net' }) : J({ error: 'all GPUs busy' }, 502), { wait: 500 });
  t('502 from /wake -> no url change, still waiting', r.ls === null && r.state.health !== 'green');
}
// 6) state none also wakes (terminated idle pod)
{
  let woke = false;
  const r = await run('s6', (p, m) => {
    if (p === '/status') return J({ state: woke ? 'starting' : 'none', pod_id: 'oldpod12345', url: 'https://oldpod12345-8000.proxy.runpod.net' });
    if (p === '/wake' && m === 'POST') { woke = true; return J({ action: 'created', state: 'starting', pod_id: 'newpod12345', url: 'https://newpod12345-8000.proxy.runpod.net' }); }
    return J({});
  }, { wait: 500, down: true });
  t('none -> POST /wake and new url saved', r.log.filter(x => x === 'W POST /wake').length === 1 && r.ls === 'https://newpod12345-8000.proxy.runpod.net');
}
// 7) Σύνδεση asks /status, wakes only if needed, then shows Έτοιμο
{
  let wakes = 0;
  const r = await run('s7', (p, m) => {
    if (p === '/status') return J({ state: 'running', pod_id: 'newpod12345', url: 'https://newpod12345-8000.proxy.runpod.net' });
    if (p === '/wake' && m === 'POST') { wakes++; return J({ action: 'noop', state: 'running', pod_id: 'newpod12345', url: 'https://newpod12345-8000.proxy.runpod.net' }); }
    return J({});
  }, { wait: 900 });
  const btn = r.w.document.getElementById('srvConnectBtn');
  btn.click();
  await sleep(400);
  t('Σύνδεση on an already running pod does not POST /wake', r.log.filter(x => x === 'W POST /wake').length === 0 && wakes === 0);
  r.w.document.getElementById('srvModeBtn').click();
  await sleep(50);
  t('panel says Έτοιμο once health is green', /Έτοιμο/.test(r.w.document.getElementById('srvHealthText').textContent) && r.state.health === 'green');
}
// 8) no wake key: Κοιμάται, no /wake
{
  const r = await run('s8', (p, m) => J({ state: 'stopped' }), { noKey: true, wait: 400, down: true });
  r.w.document.getElementById('srvModeBtn').click();
  await sleep(50);
  const txt = r.w.document.getElementById('srvHealthText').textContent;
  t('no key -> Κοιμάται, no wake call', /Κοιμάται/.test(txt) && !r.log.some(x => x === 'W POST /wake'));
}

console.log('UI tests passed:', ok);
process.exit(0);
