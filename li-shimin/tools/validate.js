/* validate.js —— 结构校验 + 全路径搜索，确认每个结局都可达 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
new vm.Script(fs.readFileSync(path.join(root, 'src/data.js'), 'utf8')).runInContext(ctx);
const DATA = ctx.window.LSM_DATA;

const statKeys = Object.keys(DATA.stats);
const nodeIds = Object.keys(DATA.nodes);
const endIds = Object.keys(DATA.endings);
const problems = [];

/* ---- 1. 结构 ---- */
nodeIds.forEach(id => {
  const n = DATA.nodes[id];
  if (!n.beats || !n.beats.length) problems.push(id + ': 缺少 beats');
  if (!n.choices || !n.choices.length) problems.push(id + ': 缺少 choices');
  if (n.tier && n.tier !== 'fate' && n.tier !== 'pivot') problems.push(id + ': 未知层级 ' + n.tier);
  (n.choices || []).forEach(c => {
    if (c.tier) problems.push(id + '/' + c.key + ': 选项级 tier 已废弃，层级应写在节点上');
    if (!c.next || !c.next.length) problems.push(id + '/' + c.key + ': 缺少 next');
    Object.keys(c.effects || {}).forEach(k => {
      if (!DATA.stats[k]) problems.push(id + '/' + c.key + ': 未知属性 ' + k);
    });
    (c.next || []).forEach(nd => {
      if (nd.to !== 'END' && !DATA.nodes[nd.to] && !DATA.endings[nd.to]) {
        problems.push(id + '/' + c.key + ': 断链 → ' + nd.to);
      }
      if (!nd.outcome || !nd.outcome.length) problems.push(id + '/' + c.key + ' → ' + nd.to + ': 缺少 outcome');
    });
  });
});

/* ---- 2. 可达性 ---- */
const reachable = new Set([DATA.meta.start]);
const queue = [DATA.meta.start];
while (queue.length) {
  const n = DATA.nodes[queue.shift()];
  if (!n) continue;
  n.choices.forEach(c => c.next.forEach(nd => {
    if (DATA.nodes[nd.to] && !reachable.has(nd.to)) { reachable.add(nd.to); queue.push(nd.to); }
  }));
}
nodeIds.forEach(id => { if (!reachable.has(id)) problems.push('不可达节点: ' + id); });

const stats = {
  chapters: DATA.chapters.length,
  nodes: nodeIds.length,
  choices: nodeIds.reduce((a, id) => a + DATA.nodes[id].choices.length, 0),
  beats: nodeIds.reduce((a, id) => a + DATA.nodes[id].beats.length, 0),
  paragraphs: nodeIds.reduce((a, id) => a + DATA.nodes[id].beats.reduce((b, x) => b + x.length, 0), 0),
  endings: endIds.length,
  chars: 0
};
nodeIds.forEach(id => {
  DATA.nodes[id].beats.forEach(b => b.forEach(s => stats.chars += s.length));
  DATA.nodes[id].choices.forEach(c => c.next.forEach(nd => nd.outcome.forEach(b => b.forEach(s => stats.chars += s.length))));
});

/* ---- 3. 全路径搜索 ---- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function pick(c, st) {
  for (let i = 0; i < c.next.length; i++) {
    const k = c.next[i].cond;
    if (!k) return i;
    const v = st[k.stat];
    const ok = k.op === '>=' ? v >= k.value : k.op === '<=' ? v <= k.value : true;
    if (ok) return i;
  }
  return c.next.length - 1;
}
function resolveEnding(st, f) {
  if (st.heart <= 3) return 'E03';
  if (st.heart >= 7 && f.jian) return 'E01';
  return 'E02';
}

const found = {};
const visited = new Set();
let budget = 8000000;
function dfs(node, st, fl, pathArr) {
  if (budget-- <= 0) return;
  const n = DATA.nodes[node];
  if (!n) return;
  const key = node + '|' + statKeys.map(k => st[k]).join(',') + '|' + Object.keys(fl).sort().join(',');
  if (visited.has(key)) return;
  visited.add(key);
  for (const c of n.choices) {
    const ei = pick(c, st);
    const ns = Object.assign({}, st);
    Object.keys(c.effects || {}).forEach(k => ns[k] = clamp(ns[k] + c.effects[k], 0, 10));
    const nf = Object.assign({}, fl);
    Object.keys(c.flags || {}).forEach(k => { if (c.flags[k]) nf[k] = true; });
    const to = c.next[ei].to;
    const np = pathArr.concat([node + c.key]);
    if (to === 'END') {
      const e = resolveEnding(ns, nf);
      if (!found[e]) found[e] = { path: np, st: ns, fl: nf };
      continue;
    }
    if (DATA.endings[to]) {
      if (!found[to]) found[to] = { path: np, st: ns, fl: nf };
      continue;
    }
    dfs(to, ns, nf, np);
  }
}

const init = {};
statKeys.forEach(k => init[k] = DATA.stats[k].initial);
dfs(DATA.meta.start, init, {}, []);

const missing = endIds.filter(id => !found[id]);
if (missing.length) problems.push('结局不可达: ' + missing.join(','));

/* ---- 输出 ---- */
console.log('=== 结构 ===');
console.log('章 ' + stats.chapters + ' · 节点 ' + stats.nodes + ' · 选项 ' + stats.choices +
  ' · 幕 ' + stats.beats + ' · 段落 ' + stats.paragraphs + ' · 结局 ' + stats.endings);
console.log('正文总字数 ' + stats.chars);
console.log('搜索状态 ' + visited.size + ' 个，预算' + (budget > 0 ? '未用尽' : '用尽'));
console.log('');
console.log('=== 结局可达性 ===');
endIds.forEach(id => {
  const e = DATA.endings[id], f = found[id];
  console.log((f ? '✓ ' : '✗ ') + id + ' ' + e.title + ' [' + e.rank + ']' +
    (f ? '  ' + f.path.join('→') : ''));
});
console.log('');
if (problems.length) {
  console.log('!!! 问题 ' + problems.length + ' 项');
  problems.forEach(p => console.log('  - ' + p));
  process.exit(1);
} else {
  console.log('校验通过：无断链、无不可达节点、' + endIds.length + '/' + endIds.length + ' 结局可达');
}