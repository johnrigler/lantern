import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(process.env.ZORKMID_TEST_DEPS ? process.env.ZORKMID_TEST_DEPS + '/package.json' : import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { /* Optional DOM tests. */ }
const root = new URL('../', import.meta.url);
const homepage = await readFile(new URL('index.html', root), 'utf8');
const client = await readFile(new URL('lantern.html', root), 'utf8');
async function until(predicate) {
  for (let i = 0; i < 150; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.fail('Game client did not settle.');
}
function environment(search = '', fail = false, artwork = null) {
  const dom = new JSDOM(client, { url: 'https://johnrigler.github.io/lantern/lantern.html' + search, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, requests = [];
  if (artwork) w.localStorage.setItem('lantern.artwork.v1.zork2', artwork);
  w.fetch = async (url, options) => {
    const path = new URL(url).pathname;
    requests.push({ path, url, options });
    if (path.endsWith('/health')) return { ok: true, json: async () => ({ games: { zork1: { present: true }, zork2: { present: true }, zork3: { present: true } } }) };
    assert(path.endsWith('/api/session'));
    if (fail) return { ok: false, status: 503, json: async () => ({ error: 'Fixture server unavailable' }) };
    const game = JSON.parse(options.body).game;
    return { ok: true, json: async () => ({ session: { id: 'fixture-' + game }, result: { stdout: 'Playing ' + game, moves: [], status: { location: game, score: 0, moves: 0 } } }) };
  };
  for (const [, script] of client.matchAll(/<script>([\s\S]*?)<\/script>/g)) w.eval(script);
  return { dom, w, requests, $: id => w.document.getElementById(id) };
}

test('homepage exposes every configured Zork game without a demonstration or an account gate', { skip: !JSDOM }, () => {
  const dom = new JSDOM(homepage, { url: 'https://johnrigler.github.io/lantern/' });
  const links = [...dom.window.document.querySelectorAll('.game-card')];
  assert.equal(links.length, 3);
  assert.deepEqual(links.map(link => new URL(link.href).searchParams.get('game')), ['zork1', 'zork2', 'zork3']);
  assert(links.every(link => new URL(link.href).searchParams.get('start') === '1'));
  assert.equal(dom.window.document.querySelector('#previewTranscript'), null);
  assert.equal(dom.window.document.querySelector('script'), null);
  assert(links.every(link => link.querySelector('strong').textContent && link.querySelector('.game-tagline').textContent));
  dom.window.close();
});

for (const game of ['zork1', 'zork2', 'zork3']) test('a direct ' + game + ' choice creates that real session once', { skip: !JSDOM }, async () => {
  const f = environment('?game=' + game + '&start=1');
  try {
    await until(() => f.w.document.body.classList.contains('playing'));
    const sessions = f.requests.filter(request => request.path.endsWith('/api/session'));
    assert.equal(sessions.length, 1);
    assert.equal(JSON.parse(sessions[0].options.body).game, game);
    assert.equal(f.$('screen').textContent, 'Playing ' + game);
    assert.equal(f.$('command').disabled, false);
  } finally { f.dom.window.close(); }
});

test('unsupported deep links stay at the visible chooser; clicking a game uses that choice', { skip: !JSDOM }, async () => {
  const f = environment('?game=unknown&start=1');
  try {
    await until(() => f.$('status').textContent.includes('Start a game'));
    assert.equal(f.requests.filter(request => request.path.endsWith('/api/session')).length, 0);
    assert.equal(f.w.document.querySelectorAll('button[data-game]').length, 3);
    f.w.document.querySelector('[data-game="zork2"]').click();
    await until(() => f.w.document.body.classList.contains('playing'));
    assert.equal(f.$('screen').textContent, 'Playing zork2');
    f.$('chooseGame').click();
    assert.equal(f.w.document.body.classList.contains('playing'), false);
  } finally { f.dom.window.close(); }
});

test('a failed launch leaves the game options available and reports the actual error', { skip: !JSDOM }, async () => {
  const f = environment('?game=zork3&start=1', true);
  try {
    await until(() => f.$('status').textContent.includes('Could not start game'));
    assert.match(f.$('status').textContent, /Fixture server unavailable/);
    assert.equal(f.w.document.body.classList.contains('playing'), false);
    assert([...f.w.document.querySelectorAll('button[data-game]')].every(button => !button.disabled));
  } finally { f.dom.window.close(); }
});

test('artwork is per game, survives reload, and never starts a session', { skip: !JSDOM }, async () => {
  const f = environment();
  const key = 'lantern.artwork.v1.zork2';
  const custom = 'data:image/webp;base64,AA==';
  try {
    const { w, $ } = f;
    w.URL.createObjectURL = () => 'blob:fixture';
    w.URL.revokeObjectURL = () => {};
    w.Image = class {
      naturalWidth = 800;
      naturalHeight = 1200;
      async decode() {}
    };
    w.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {} });
    w.HTMLCanvasElement.prototype.toDataURL = function () {
      assert.deepEqual([this.width, this.height], [256, 384]);
      return custom;
    };
    const row = $('artworkRows').children[1];
    const input = row.querySelector('input');
    const reset = row.querySelectorAll('button')[1];
    const select = async type => {
      Object.defineProperty(input, 'files', { configurable: true, value: [new w.File(['fixture'], 'poster', { type })] });
      await input.onchange();
    };
    assert(reset.disabled);
    await select('image/png');
    assert.equal(w.localStorage.getItem(key), custom);
    assert.equal(row.querySelector('img').src, custom);
    assert.equal(w.document.querySelector('[data-game="zork2"] img').src, custom);
    assert.equal(w.document.querySelector('[data-game="zork1"] img').getAttribute('src'), 'assets/zork1.webp');
    await select('text/plain');
    assert.equal(w.localStorage.getItem(key), custom);
    assert.match($('artworkStatus').textContent, /Choose a JPEG/);
    const reloaded = environment('', false, custom);
    try {
      await until(() => reloaded.$('status').textContent.includes('Start a game'));
      assert.equal(reloaded.w.document.querySelector('[data-game="zork2"] img').src, custom);
    } finally { reloaded.dom.window.close(); }
    reset.click();
    assert.equal(w.localStorage.getItem(key), null);
    assert.equal(row.querySelector('img').getAttribute('src'), 'assets/zork2.webp');
    assert.equal(f.requests.filter(request => request.path.endsWith('/api/session')).length, 0);
  } finally { f.dom.window.close(); }
});

for (const endpoint of ['http://localhost:7788/', 'http://127.0.0.1:7788/', 'http://[::1]:7788/']) {
  test('HTTPS client accepts loopback HTTP: ' + endpoint, {skip: !JSDOM}, async () => {
    const f = environment('?server=' + encodeURIComponent(endpoint));
    try {
      await until(() => f.requests.some(r => r.path.endsWith('/health')));
      const health = f.requests.find(r => r.path.endsWith('/health'));
      assert.equal(health.url, endpoint + 'health');
      assert.equal(health.options.targetAddressSpace, 'loopback');
    } finally { f.dom.window.close(); }
  });
}
test('HTTPS client still rejects remote HTTP game servers', {skip: !JSDOM}, async () => {
  const f = environment('?server=' + encodeURIComponent('http://example.test:7788/'));
  try {
    await until(() => f.requests.some(r => r.path.endsWith('/health')));
    assert.equal(f.requests.find(r => r.path.endsWith('/health')).url, 'https://rigler.org/lantern/health');
  } finally { f.dom.window.close(); }
});

test("embedded game accepts one turn only from its same-origin parent", {skip: !JSDOM}, async () => {
  const messages=[], parent={postMessage:(data,origin)=>messages.push({data,origin})};
  const scripts=[...client.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  // Use a fresh frame so the parent is in place before Lantern boots.
  const frame=new JSDOM(client,{url:"https://johnrigler.github.io/lantern/lantern.html?mogwaiControl=1",runScripts:"outside-only",pretendToBeVisual:true}).window;
  Object.defineProperty(frame,"parent",{value:parent});
  const moves=[];
  frame.fetch=async (url,options)=>{
    if(url.endsWith("/health"))return {ok:true,json:async()=>({games:{}})};
    if(url.endsWith("/move"))moves.push(JSON.parse(options.body).command);
    return {ok:true,json:async()=>({session:{id:"fixture",game:"zork1",moves},result:{stdout:"Turn "+moves.length,moves,status:{location:"Test",score:0,moves:moves.length}}})};
  };
  for(const [,script] of scripts)frame.eval(script);
  frame.document.querySelector("[data-game=zork1]").click();
  await until(()=>messages.some(v=>v.data.game==="zork1"));
  const {data:game,origin}=messages.find(v=>v.data.game==="zork1");
  const receive=(source,origin,extra={})=>frame.dispatchEvent(new frame.MessageEvent("message",{
    source,origin,data:{type:game.type,op:"input",key:game.key,sequence:1,action:"move",command:"nw",...extra}
  }));
  receive(parent,"https://other.example.org");
  receive({},origin);
  receive(parent,origin,{key:"other"});
  assert.deepEqual(moves,[]);
  receive(parent,origin);
  receive(parent,origin);
  await until(()=>messages.some(v=>v.data.op==="ack"));
  assert.deepEqual(moves,["nw"]);
  assert.equal(messages.at(-1).data.ok,true);
  assert.match(frame.document.getElementById("screen").textContent,/Turn 1/);
  assert(!JSON.stringify(messages).includes("fixture"));
  frame.close();
});
