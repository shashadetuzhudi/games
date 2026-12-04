/* make-graph.js —— 生成分支图谱（交互 HTML + Mermaid 源） */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
new vm.Script(fs.readFileSync(path.join(root, 'src/data.js'), 'utf8')).runInContext(ctx);
const D = ctx.window.LSM_DATA;

const NODES = Object.keys(D.nodes).sort((a, b) => D.nodes[a].order - D.nodes[b].order);
const ENDS = Object.keys(D.endings);

function nodeTier(n) {
  if (n.tier === 'fate' || n.tier === 'pivot') return n.tier;
  const c = (n.choices || []).find(x => x.tier === 'fate' || x.tier === 'pivot');
  return c ? c.tier : '';
}
const outDir = path.join(root, 'graph');
fs.mkdirSync(outDir, { recursive: true });

/* ---------- 布局 ---------- */
const COL_W = 350, ROW_H = 108, X0 = 90, Y0 = 80;
const NODE_W = 236, NODE_H = 66;
const END_X = X0 + 6 * COL_W;
const colX = ch => X0 + (ch - 1) * COL_W;
const rowY = order => Y0 + (order - 1) * ROW_H;
const END_H = 60, END_GAP = 74;
const endY = i => Y0 + i * END_GAP;

const nodePos = {};
NODES.forEach(id => {
  const n = D.nodes[id];
  nodePos[id] = { x: colX(n.chapter), y: rowY(n.order), w: NODE_W, h: NODE_H };
});
const endPos = {};
ENDS.forEach((id, i) => { endPos[id] = { x: END_X, y: endY(i), w: 210, h: END_H }; });

const W = END_X + 250;
const H = Math.max(
  Y0 + NODES.length * ROW_H + 40,
  Y0 + ENDS.length * END_GAP + 60
);

/* ---------- 边 ---------- */
const edges = [];
NODES.forEach(id => {
  const n = D.nodes[id];
  n.choices.forEach(c => {
    c.next.forEach((nd, k) => {
      const to = nd.to;
      edges.push({
        from: id, key: c.key, text: c.text, tier: nodeTier(n),
        cond: nd.cond || null, fallback: !nd.cond && k > 0,
        to, toEnd: !!D.endings[to], end: to === 'END',
        effects: c.effects || {}
      });
    });
  });
});

/* ---------- 交互 HTML ---------- */
const RANK_COLOR = { S: '#c2a05a', A: '#8fa9cf', B: '#7f9c81', C: '#b08d6a', D: '#a8443a' };

const payload = {
  nodes: NODES.map(id => {
    const n = D.nodes[id];
    return {
      id, title: n.title, chapter: n.chapter, order: n.order, place: n.place,
      beats: n.beats.length,
      paras: n.beats.reduce((a, b) => a + b.length, 0),
      prompt: n.prompt,
      choices: n.choices.map(c => ({
        key: c.key, text: c.text, tier: nodeTier(n),
        effects: c.effects || {}, flags: c.flags || {},
        next: c.next.map(x => ({ to: x.to, cond: x.cond || null }))
      }))
    };
  }),
  edges,
  endings: ENDS.map(id => ({
    id, title: D.endings[id].title, rank: D.endings[id].rank,
    kind: D.endings[id].kind, hint: D.endings[id].hint
  })),
  chapters: D.chapters,
  stats: D.stats,
  meta: D.meta,
  rankColor: RANK_COLOR,
  layout: { nodePos, endPos, W, H, NODE_W, NODE_H }
};

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>李世民：加冕之前 · 分支图谱</title>
<style>
  :root{
    --bg:#0b0c0e; --panel:#14171b; --line:#272c33; --ink:#e8e2d6; --dim:#c2b9a8;
    --muted:#7e7568; --gold:#c2a05a; --red:#a8443a;
  }
  *{box-sizing:border-box}
  html,body{height:100%;margin:0;background:var(--bg);color:var(--ink);
    font-family:"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif;overflow:hidden}
  #wrap{display:grid;grid-template-columns:1fr 330px;height:100vh}
  #canvas{position:relative;overflow:hidden;cursor:grab}
  #canvas.drag{cursor:grabbing}
  svg{display:block;width:100%;height:100%}
  #side{border-left:1px solid var(--line);background:var(--panel);overflow-y:auto;padding:22px 20px}
  #side h1{margin:0 0 4px;font-size:16px;font-weight:500;letter-spacing:.12em;
    font-family:"Songti SC","SimSun",serif}
  #side .sub{font-size:11px;color:var(--muted);letter-spacing:.1em;margin-bottom:20px}
  .sec{font-size:11px;color:var(--muted);letter-spacing:.2em;margin:22px 0 10px}
  .node-box{fill:#14171b;stroke:#333a44;stroke-width:1;rx:3}
  .node-box.fate{stroke:#6d3a34}
  .node-box.pivot{stroke:#5a4a2c}
  .node-label{fill:#e8e2d6;font-size:13.5px;font-family:"Songti SC","SimSun",serif;pointer-events:none}
  .node-id{fill:#6f6759;font-size:10px;letter-spacing:.1em;pointer-events:none}
  .node-pt{fill:#8c8272;font-size:10.5px;pointer-events:none}
  .edge{fill:none;stroke:#333a44;stroke-width:1.1}
  .edge.fate{stroke:#5c3a34}
  .edge.cond{stroke-dasharray:4 4}
  .edge.dim{opacity:.12}
  .edge.hi{stroke-width:2.2;opacity:1}
  .end-box{stroke-width:1;fill:#12151a;rx:3}
  .end-label{font-size:13px;font-family:"Songti SC","SimSun",serif;pointer-events:none}
  .end-rank{font-size:9.5px;fill:#7e7568;letter-spacing:.14em;pointer-events:none}
  .ch-band{fill:#ffffff;fill-opacity:.012}
  .ch-label{fill:#5d5648;font-size:11px;letter-spacing:.28em;
    font-family:"Songti SC","SimSun",serif}
  .ch-year{fill:#494335;font-size:10px;letter-spacing:.12em}
  #hud{position:absolute;left:16px;top:14px;display:flex;gap:8px;align-items:center}
  #hud button{appearance:none;background:rgba(20,23,27,.9);border:1px solid var(--line);
    color:var(--dim);font-size:11.5px;letter-spacing:.1em;padding:6px 12px;border-radius:2px;cursor:pointer}
  #hud button:hover{border-color:#6d5a34;color:#e0c98d}
  #hud .tip{font-size:11px;color:var(--muted);letter-spacing:.06em}
  #legend{position:absolute;right:14px;bottom:14px;background:rgba(20,23,27,.92);
    border:1px solid var(--line);padding:12px 14px;font-size:11px;color:var(--muted);line-height:1.9}
  #legend i{display:inline-block;width:18px;height:0;border-top:2px solid;vertical-align:middle;margin-right:7px}
  @media (max-width:860px){
    #wrap{grid-template-columns:1fr;grid-template-rows:1fr auto}
    #side{border-left:none;border-top:1px solid var(--line);max-height:42vh;padding:16px}
    #legend{display:none}
    #hud{left:10px;top:10px}
    #hud .tip{display:none}
  }
  .swatch{display:inline-block;width:7px;height:7px;border-radius:1px;margin-right:6px}
  .dt{font-size:11.5px;color:var(--muted);margin:2px 0}
  .key{display:inline-block;width:18px;height:18px;line-height:17px;text-align:center;
    border:1px solid var(--line);color:var(--dim);font-size:10.5px;margin-right:8px}
  .choice-row{padding:8px 0;border-bottom:1px solid #1d2127;font-size:12px;line-height:1.75}
  .choice-row b{font-weight:500;color:var(--ink)}
  .arrow{color:#5d5648}
  .endrow{display:flex;gap:8px;align-items:baseline;padding:6px 0;border-bottom:1px solid #1d2127;font-size:12px}
  .rank-badge{font-size:9.5px;border:1px solid;padding:0 4px;line-height:15px}
  a{color:var(--gold)}
</style>
</head>
<body>
<div id="wrap">
  <div id="canvas">
    <svg id="svg"></svg>
    <div id="hud">
      <button id="fit">适应窗口</button>
      <button id="reset">重置</button>
      <span class="tip">滚轮缩放 · 拖拽平移 · 点击节点看详情</span>
    </div>
    <div id="legend">
      <div><i style="border-color:#333a44"></i>普通分支</div>
      <div><i style="border-color:#5c3a34;border-top-style:dashed"></i>条件分支</div>
      <div>
        <span class="swatch" style="background:#c2a05a"></span>S
        <span class="swatch" style="background:#8fa9cf"></span>A
        <span class="swatch" style="background:#7f9c81"></span>B
        <span class="swatch" style="background:#b08d6a"></span>C
        <span class="swatch" style="background:#a8443a"></span>D
      </div>
    </div>
  </div>
  <aside id="side">
    <h1>李世民：加冕之前</h1>
    <div class="sub">分支图谱 · 6 章 · 16 节点 · 12 结局</div>
    <div id="detail"></div>
    <div class="sec">全部结局</div>
    <div id="ending-list"></div>
  </aside>
</div>
<script>
const G = ${JSON.stringify(payload)};
const NS = 'http://www.w3.org/2000/svg';
const svg = document.getElementById('svg');
const view = { x: 0, y: 0, k: 1 };
let gRoot, gEdges, gNodes, gEnds, gBands;

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function build() {
  svg.setAttribute('viewBox', '0 0 ' + G.layout.W + ' ' + G.layout.H);
  gRoot = el('g', { id: 'root' }, svg);
  gBands = el('g', {}, gRoot);
  gEdges = el('g', {}, gRoot);
  gNodes = el('g', {}, gRoot);
  gEnds = el('g', {}, gRoot);

  // 章节底纹
  G.chapters.forEach(ch => {
    const x = 90 + (ch.n - 1) * 350 - 26;
    const w = 350 - 30;
    el('rect', { x, y: 0, width: w, height: G.layout.H, class: 'ch-band' }, gBands);
    el('text', { x: x + 14, y: 34, class: 'ch-label' }, gBands).textContent = '第' + ch.n + '章 ' + ch.title;
    el('text', { x: x + 14, y: 52, class: 'ch-year' }, gBands).textContent = ch.year;
  });

  // 节点
  G.nodes.forEach(n => {
    const p = G.layout.nodePos[n.id];
    const g = el('g', { 'data-node': n.id, style: 'cursor:pointer' }, gNodes);
    const hasFate = n.tier === 'fate';
    const hasPivot = n.tier === 'pivot';
    el('rect', {
      x: p.x, y: p.y, width: p.w, height: p.h,
      class: 'node-box' + (hasFate ? ' fate' : hasPivot ? ' pivot' : '')
    }, g);
    el('text', { x: p.x + 14, y: p.y + 26, class: 'node-id' }, g).textContent = n.id;
    el('text', { x: p.x + 14, y: p.y + 46, class: 'node-label' }, g).textContent = n.title;
    el('text', { x: p.x + p.w - 14, y: p.y + 26, class: 'node-id', 'text-anchor': 'end' }, g)
      .textContent = (hasFate ? '命途' : hasPivot ? '抉择' : '') + ' · ' + n.choices.length + '项';
    el('text', { x: p.x + p.w - 14, y: p.y + 46, class: 'node-pt', 'text-anchor': 'end' }, g)
      .textContent = n.place;
    g.addEventListener('click', ev => { ev.stopPropagation(); detail(n.id); });
  });

  // 结局
  G.endings.forEach((e, i) => {
    const p = G.layout.endPos[e.id];
    const c = G.rankColor[e.rank] || '#7e7568';
    const g = el('g', { 'data-end': e.id }, gEnds);
    el('rect', { x: p.x, y: p.y, width: p.w, height: p.h, class: 'end-box', stroke: c }, g);
    el('text', { x: p.x + 12, y: p.y + 24, class: 'end-rank' }, g).textContent = e.id + ' · ' + e.rank;
    el('text', { x: p.x + 12, y: p.y + 44, class: 'end-label', fill: c }, g).textContent = e.title;
    g.addEventListener('click', () => showEnding(e.id));
  });

  // 边
  G.edges.forEach((ed, i) => {
    const s = G.layout.nodePos[ed.from];
    const t = ed.toEnd ? G.layout.endPos[ed.to] : (G.layout.nodePos[ed.to] || null);
    if (!t) return;
    let d, sx, sy, tx, ty;
    if (!ed.toEnd && t.x === s.x) {
      sx = s.x + s.w / 2; sy = s.y + s.h;
      tx = t.x + t.w / 2; ty = t.y;
      d = 'M' + sx + ',' + sy + ' C' + sx + ',' + (sy + 30) + ' ' + tx + ',' + (ty - 30) + ' ' + tx + ',' + ty;
    } else {
      sx = s.x + s.w; sy = s.y + s.h / 2;
      tx = t.x; ty = t.y + t.h / 2;
      const mx = (sx + tx) / 2;
      d = 'M' + sx + ',' + sy + ' C' + mx + ',' + sy + ' ' + mx + ',' + ty + ' ' + tx + ',' + ty;
    }
    let cls = 'edge';
    if (ed.cond) cls += ' cond';
    if (ed.tier === 'fate') cls += ' fate';
    const p = el('path', { d, class: cls, 'data-from': ed.from, 'data-to': ed.to || '' }, gEdges);
    if (ed.toEnd) {
      p.setAttribute('stroke', G.rankColor[G.endings.find(x => x.id === ed.to).rank] || '#333a44');
      p.setAttribute('opacity', '0.18');
    } else {
      p.setAttribute('opacity', '0.55');
    }
  });

  detail(G.nodes[0].id);
}

function clearHi() {
  document.querySelectorAll('.edge').forEach(p => { p.classList.remove('hi', 'dim'); });
}
function highlight(id) {
  clearHi();
  document.querySelectorAll('.edge').forEach(p => {
    if (p.getAttribute('data-from') === id) p.classList.add('hi');
    else p.classList.add('dim');
  });
}

function detail(id) {
  const n = G.nodes.find(x => x.id === id);
  if (!n) return;
  highlight(id);
  const rows = n.choices.map(c => {
    const eff = Object.keys(c.effects).map(k => G.stats[k].name + (c.effects[k] > 0 ? '+' : '−') + Math.abs(c.effects[k])).join('、') || '—';
    const dest = c.next.map(x => x.to === 'END' ? '结局判定' : (G.endings.find(e => e.id === x.to) ? '结局 ' + x.to : x.to)).join(' / ');
    return '<div class="choice-row"><span class="key">' + c.key + '</span><b>' + c.text + '</b>' +
      '<div class="dt">' + (n.tier === 'fate' ? '命途' : n.tier === 'pivot' ? '抉择' : '处置') +
      '　' + eff + '</div>' +
      '<div class="dt"><span class="arrow">→</span> ' + dest + '</div></div>';
  }).join('');
  document.getElementById('detail').innerHTML =
    '<div style="font-family:\\'Songti SC\\',serif;font-size:20px;letter-spacing:.08em;margin-bottom:6px">' + n.title + '</div>' +
    '<div class="dt">' + n.id + ' · 第' + n.chapter + '章 · ' + n.place + '</div>' +
    '<div class="dt">' + n.beats + ' 幕 · ' + n.paras + ' 段</div>' +
    '<div style="margin:14px 0 8px;font-size:12.5px;color:#c2b9a8;font-family:\\'Songti SC\\',serif">' + n.prompt + '</div>' +
    rows;
}

function showEnding(id) {
  const e = G.endings.find(x => x.id === id);
  if (!e) return;
  document.getElementById('detail').innerHTML =
    '<div style="font-family:\\'Songti SC\\',serif;font-size:20px;color:' + G.rankColor[e.rank] +
    ';letter-spacing:.08em;margin-bottom:6px">' + e.title + '</div>' +
    '<div class="dt">' + e.id + ' · ' + e.rank + ' · ' + e.kind + '</div>' +
    '<div style="margin-top:14px;font-size:12.5px;line-height:2;color:#a9a094">' + e.hint + '</div>';
}

function endingList() {
  document.getElementById('ending-list').innerHTML = G.endings.map(e =>
    '<div class="endrow"><span class="rank-badge" style="color:' + G.rankColor[e.rank] +
    ';border-color:' + G.rankColor[e.rank] + '">' + e.id + '</span>' +
    '<span style="color:' + G.rankColor[e.rank] + '">' + e.title + '</span>' +
    '<span style="margin-left:auto;color:#5d5648;font-size:10px">' + e.rank + '</span></div>'
  ).join('');
}

/* 平移缩放 */
let dragging = false, lx = 0, ly = 0;
const canvas = document.getElementById('canvas');
canvas.addEventListener('mousedown', e => {
  if (e.target.closest('[data-node]') || e.target.closest('[data-end]')) return;
  dragging = true; lx = e.clientX; ly = e.clientY; canvas.classList.add('drag');
});
window.addEventListener('mouseup', () => { dragging = false; canvas.classList.remove('drag'); });
window.addEventListener('mousemove', e => {
  if (!dragging) return;
  view.x += e.clientX - lx; view.y += e.clientY - ly;
  lx = e.clientX; ly = e.clientY; apply();
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const k2 = Math.max(0.25, Math.min(2.6, view.k * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  view.x = mx - (mx - view.x) * (k2 / view.k);
  view.y = my - (my - view.y) * (k2 / view.k);
  view.k = k2; apply();
}, { passive: false });

function apply() {
  gRoot.setAttribute('transform',
    'translate(' + view.x + ',' + view.y + ') scale(' + view.k + ')');
}

function fit() {
  const r = canvas.getBoundingClientRect();
  const k = Math.min(r.width / G.layout.W, r.height / G.layout.H) * 0.95;
  view.k = k;
  view.x = (r.width - G.layout.W * k) / 2;
  view.y = (r.height - G.layout.H * k) / 2;
  apply();
}

document.getElementById('fit').addEventListener('click', fit);
document.getElementById('reset').addEventListener('click', () => { view.x = 0; view.y = 0; view.k = 1; apply(); fit(); });

build();
endingList();
if (window.innerWidth < 860) { fit(); }
else { view.k = 0.62; view.x = 18; view.y = 6; apply(); }

let lastW = window.innerWidth;
window.addEventListener('resize', () => {
  if (Math.abs(window.innerWidth - lastW) > 40) { lastW = window.innerWidth; fit(); }
});
<\/script>
</body>
</html>
`;

fs.writeFileSync(path.join(outDir, '分支图谱.html'), html, 'utf8');
console.log('graph/分支图谱.html  ' + (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1) + ' KB，边 ' + edges.length);

/* ---------- Mermaid ---------- */
{
  let m = 'flowchart TD\n';
  D.chapters.forEach(ch => {
    m += '  subgraph C' + ch.n + '["第' + ch.n + '章 ' + ch.title + ' · ' + ch.year + '"]\n';
    NODES.filter(id => D.nodes[id].chapter === ch.n).forEach(id => {
      m += '    ' + id + '["' + id + ' ' + D.nodes[id].title + '"]\n';
    });
    m += '  end\n';
  });
  Object.keys(D.endings).forEach(id => {
    m += '  ' + id + '(["' + id + ' ' + D.endings[id].title + ' [' + D.endings[id].rank + ']"])\n';
  });
  edges.forEach(e => {
    const label = e.key + (e.cond ? '·条件' : '');
    m += '  ' + e.from + ' -- "' + label + '" --> ' + (e.end ? 'ENDJUDGE' : e.to) + '\n';
  });
  m += '  ENDJUDGE{"按属性判定<br/>E01 / E02 / E03"}\n';
  m += '  ENDJUDGE --> E01\n  ENDJUDGE --> E02\n  ENDJUDGE --> E03\n';
  /* 输出成 Markdown，GitHub 会直接把 mermaid 代码块渲染成图 */
  const FENCE = '```';
  const md = '# 分支图谱\n\n' +
    '> 由 `tools/make-graph.js` 从 `src/data.js` 自动导出。GitHub 会直接把下面的代码块渲染成图。\n\n' +
    FENCE + 'mermaid\n' + m + FENCE + '\n';
  fs.writeFileSync(path.join(outDir, '分支图谱.md'), md, 'utf8');
  console.log('graph/分支图谱.md  ' + md.split('\n').length + ' 行');
}