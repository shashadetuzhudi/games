/* test-engine.js —— 用微型 DOM 桩真实执行引擎，跑完整对局 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const argFile = process.argv.find(a => a.startsWith('--file='));
let dataSrc, engineSrc;
if (argFile) {
  // 直接测构建产物：从单文件 HTML 里抽出两段脚本
  const html = fs.readFileSync(path.join(root, argFile.slice(7)), 'utf8');
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (blocks.length < 2) { console.error('产物里没有找到脚本块'); process.exit(1); }
  dataSrc = blocks[0];
  engineSrc = blocks[1];
  console.log('[模式] 构建产物 ' + argFile.slice(7));
} else {
  dataSrc = fs.readFileSync(path.join(root, 'src/data.js'), 'utf8');
  engineSrc = fs.readFileSync(path.join(root, 'src/engine.js'), 'utf8');
  console.log('[模式] 源码 src/');
}

/* ---------- 微型 DOM ---------- */
const registry = new Map();
function mkEl(sel) {
  const el = {
    sel, _html: '', _text: '', hidden: false, offsetWidth: 1, style: {}, listeners: {},
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      toggle(c, f) { const on = f === undefined ? !this._s.has(c) : !!f; on ? this._s.add(c) : this._s.delete(c); return on; },
      contains(c) { return this._s.has(c); }
    },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    getAttribute(k) { return this['_a_' + k]; },
    setAttribute(k, v) { this['_a_' + k] = v; },
    closest() { return null; }
  };
  Object.defineProperty(el, 'innerHTML', { get() { return el._html; }, set(v) { el._html = String(v); } });
  Object.defineProperty(el, 'textContent', { get() { return el._text; }, set(v) { el._text = String(v); } });
  return el;
}
const get = s => { if (!registry.has(s)) registry.set(s, mkEl(s)); return registry.get(s); };
const screenEls = ['home', 'read', 'end', 'gallery'].map(s => {
  const e = mkEl('#screen-' + s);
  if (s === 'home') e.classList.add('is-active');
  return e;
});
const document = {
  readyState: 'complete',
  querySelector: get,
  querySelectorAll: q => (q === '.screen' ? screenEls : []),
  getElementById: id => get('#' + id),
  addEventListener() {},
  createElement() { return mkEl('c'); }
};
const store = new Map();
const localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};
const window = { scrollTo() {}, localStorage, document };
const ctx = {
  window, document, localStorage,
  location: { search: '?dev=1', hash: '' },
  alert() {}, console, setTimeout, clearTimeout
};
ctx.globalThis = ctx;
vm.createContext(ctx);

new vm.Script(dataSrc).runInContext(ctx);
new vm.Script(engineSrc).runInContext(ctx);

const G = window.__LSM;
if (!G) { console.error('引擎加载失败'); process.exit(1); }

/* ---------- 对局驱动 ---------- */
function play(pick) {
  G.start();
  let guard = 0;
  while (guard++ < 600) {
    const st = G.snap();
    if (st.phase === 'ending') break;
    if (st.phase === 'choice') {
      const node = G.DATA.nodes[st.nodeId];
      G.choose(pick(node, st));
    } else G.advance();
  }
  const st = G.snap();
  if (!st.endingId) throw new Error('对局未收束');
  return st;
}

/* ---------- 1. 固定路径 ---------- */
const fixed = play(() => 0);
console.log('[固定路径·全甲] 结局 ' + fixed.endingId + '  ' + G.DATA.endings[fixed.endingId].title);

const endHTML = get('#end-wrap')._html;
if (!endHTML.includes(G.DATA.endings[fixed.endingId].title)) {
  console.error('结局页未渲染标题'); process.exit(1);
}

/* ---------- 2. 随机覆盖 ---------- */
const N = parseInt(process.argv[2] || '4000', 10) || 4000;
const dist = {};
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const st = play(node => Math.floor(Math.random() * node.choices.length));
  dist[st.endingId] = (dist[st.endingId] || 0) + 1;
}
const ids = Object.keys(G.DATA.endings);
console.log('\n[随机 ' + N + ' 局] 用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
ids.forEach(id => {
  const n = dist[id] || 0;
  console.log('  ' + (n ? '✓' : '✗') + ' ' + id + ' ' + G.DATA.endings[id].title.padEnd(6, '　') +
    ' ' + (n / N * 100).toFixed(2) + '%');
});
const miss = ids.filter(id => !dist[id]);
console.log('\n覆盖 ' + (ids.length - miss.length) + '/' + ids.length + (miss.length ? ' 缺: ' + miss.join(',') : ''));
if (miss.length) process.exit(1);