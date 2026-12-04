/* export-docs.js —— 从 src/data.js 导出全部文档 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
new vm.Script(fs.readFileSync(path.join(root, 'src/data.js'), 'utf8')).runInContext(ctx);
const D = ctx.window.LSM_DATA;

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const CNUM = n => CN[n] || String(n);
const outDir = path.join(root, 'docs');
fs.mkdirSync(outDir, { recursive: true });

const NODES = Object.keys(D.nodes).sort((a, b) => D.nodes[a].order - D.nodes[b].order);

const PURPOSE = {
  N01: '立人设。父亲问「这话你记住没有」，一次表态定下父子关系的基调。',
  N02: '立心性。母亲临终把话说透，接不接这句遗言，决定你把自己放在什么位置。',
  N03: '第一次争出头。勤王要不要去、怎么去，决定你在父亲眼里是儿子还是将领。',
  N04: '第一次拿命赌。三十骑面对数万骑，冲与不冲，直接通向死亡结局。',
  N05: '替父亲决定怎么活。面对江都的猜忌，是自证、拖延、自污，还是另开门路。',
  N06: '决定这个家反不反。晋阳起兵的分岔口，选错就没有后面。',
  N07: '决定这一仗退不退。雨季断粮，父亲要撤，你只有一次机会推翻他。',
  N08: '第一次独立挂帅。薛举压境，你怎么打，决定你在军中的分量。',
  N09: '收不收一个降将。尉迟敬德解甲，你的处置方式决定日后玄武门有没有人挡箭。',
  N10: '一战定中原。三千五百对三十万，怎么打，决定你杀不杀窦建德。',
  N11: '功高之后怎么退。交兵权、硬扛、去洛阳、称病，四条路四个结局。',
  N12: '兄弟摊牌。东宫那杯酒，喝不喝，决定裂痕的深浅。',
  N13: '得知杀局。告发、出逃、先发、按兵，这一夜决定还有没有玄武门。',
  N14: '怎么把兄弟骗进宫。假奏、直陈、兵变、夜遁。',
  N15: '动不动手。临湖殿前的一箭，是整局最关键的一次抉择。',
  N16: '善后。杀多少、用不用东宫旧臣，决定你是贞观、天可汗，还是血冠。'
};

/* ---------- 格式化 ---------- */
const STAT_NAME = k => D.stats[k].name;
function fmtEffects(e) {
  const keys = Object.keys(e || {});
  if (!keys.length) return '—';
  return keys.map(k => STAT_NAME(k) + (e[k] > 0 ? '+' : '−') + Math.abs(e[k])).join('、');
}
function fmtCond(c) {
  if (!c) return '';
  if (c.all) return c.all.map(fmtCond).join(' 且 ');
  const op = { '>=': '≥', '<=': '≤', '>': '>', '<': '<', '==': '=' }[c.op] || c.op;
  return STAT_NAME(c.stat) + ' ' + op + ' ' + c.value;
}
function fmtFlags(f) {
  const k = Object.keys(f || {}).filter(x => f[x]);
  return k.length ? k.map(x => D.meta.flagLabels[x] || x).join('、') : '—';
}
function tierName(t) { return t === 'fate' ? '命途' : t === 'pivot' ? '抉择' : '处置'; }
/* 层级属于节点；老数据若只标在选项上，取第一条兜底 */
function nodeTier(n) {
  if (n.tier === 'fate' || n.tier === 'pivot') return n.tier;
  const c = (n.choices || []).find(x => x.tier === 'fate' || x.tier === 'pivot');
  return c ? c.tier : '';
}

/* 统计某结局可由哪些节点直达 */
const endingFrom = {};
NODES.forEach(id => {
  D.nodes[id].choices.forEach(c => c.next.forEach(nd => {
    if (D.endings[nd.to]) (endingFrom[nd.to] = endingFrom[nd.to] || []).push(id + c.key);
  }));
});

/* ================= 1. 全文内容 ================= */
{
  let md = '# 全文内容\n\n';
  md += '> 由 `tools/export-docs.js` 从 `src/data.js` 自动导出。改内容请改 data.js，不要改本文。\n\n';
  md += '---\n\n';

  D.chapters.forEach(ch => {
    md += '## 第' + CNUM(ch.n) + '章　' + ch.title + '\n\n';
    md += '**' + ch.year + '　·　' + ch.place + '**\n\n';
    md += '> ' + ch.epigraph + '\n\n';

    NODES.filter(id => D.nodes[id].chapter === ch.n).forEach(id => {
      const n = D.nodes[id];
      md += '### ' + n.order + '. ' + n.title + '　（' + n.place + '）\n\n';
      n.beats.forEach((beat, bi) => {
        md += '**第' + CNUM(bi + 1) + '幕**\n\n';
        beat.forEach(p => { md += p + '\n\n'; });
      });

      md += '**抉择**：' + n.prompt + '\n\n';
      n.choices.forEach(c => {
        md += '- **' + c.key + '　' + c.text + '**\n';
        md += '  - 类型：' + tierName(nodeTier(n)) + '　效果：' + fmtEffects(c.effects) +
              '　印记：' + fmtFlags(c.flags) + '\n';
        c.next.forEach((nd, i) => {
          const cond = nd.cond ? '　条件：' + fmtCond(nd.cond) : (i > 0 ? '　（兜底）' : '');
          const dest = nd.to === 'END' ? '结局（由属性判定 E01/E02/E03）'
                    : D.endings[nd.to] ? '结局 ' + nd.to + '《' + D.endings[nd.to].title + '》'
                    : nd.to + '《' + D.nodes[nd.to].title + '》';
          md += '\n  > **→ ' + dest + '**' + cond + '\n  >\n';
          nd.outcome.forEach(beat => beat.forEach(p => { md += '  > ' + p + '\n  >\n'; }));
          if (nd.brief) md += '  > *' + nd.brief + '*\n';
        });
        md += '\n';
      });
      md += '---\n\n';
    });
  });

  md += '## 结局\n\n';
  Object.keys(D.endings).forEach(id => {
    const e = D.endings[id];
    md += '### ' + id + '　' + e.title + '　[' + e.rank + ']\n\n';
    md += '*' + e.kind + '　·　' + e.hint + '*\n\n';
    e.text.forEach(p => { md += p + '\n\n'; });
    md += '> 「' + e.epitaph + '」\n\n';
  });

  fs.writeFileSync(path.join(outDir, '全文内容.md'), md, 'utf8');
  console.log('docs/全文内容.md  ' + (Buffer.byteLength(md, 'utf8') / 1024).toFixed(1) + ' KB');
}

/* ================= 2. 分支明细 ================= */
{
  let md = '# 分支明细\n\n';
  md += '> 自动导出。每一行是一条边：某个节点选了某个选项，在满足条件时通向哪里。\n\n';
  md += '## 全部边\n\n';
  md += '| # | 节点 | 选项 | 文本 | 类型 | 效果 | 印记 | 条件 | 去向 |\n';
  md += '|---|------|------|------|------|------|------|------|------|\n';
  let i = 0;
  NODES.forEach(id => {
    const n = D.nodes[id];
    n.choices.forEach(c => {
      c.next.forEach((nd, k) => {
        i++;
        const dest = nd.to === 'END' ? '结局判定' :
          D.endings[nd.to] ? nd.to + ' ' + D.endings[nd.to].title :
          nd.to + ' ' + D.nodes[nd.to].title;
        md += '| ' + i + ' | ' + id + ' ' + n.title + ' | ' + c.key + ' | ' +
          c.text.replace(/\|/g, '\\|') + ' | ' + tierName(nodeTier(n)) + ' | ' + fmtEffects(c.effects) +
          ' | ' + fmtFlags(c.flags) + ' | ' + (nd.cond ? fmtCond(nd.cond) : (k > 0 ? '兜底' : '—')) +
          ' | ' + dest + ' |\n';
      });
    });
  });

  md += '\n## 条件边\n\n';
  md += '引擎按顺序判定 `next` 数组，命中第一条条件即走该条；都不命中则走最后一条。\n\n';
  md += '| 节点 | 选项 | 判定 | 条件 | 成立去向 | 不成立去向 |\n|---|---|---|---|---|---|\n';
  NODES.forEach(id => {
    D.nodes[id].choices.forEach(c => {
      const conds = c.next.filter(x => x.cond);
      if (!conds.length) return;
      conds.forEach(nd => {
        const dest = D.endings[nd.to] ? '结局 ' + nd.to : nd.to;
        const other = c.next.find(x => !x.cond);
        md += '| ' + id + ' | ' + c.key + ' | ' + fmtCond(nd.cond) + ' | ' + fmtCond(nd.cond) +
          ' | ' + dest + ' | ' + (other ? (D.endings[other.to] ? '结局 ' + other.to : other.to) : '—') + ' |\n';
      });
    });
  });

  md += '\n## 结局入口\n\n';
  md += '| 结局 | 名称 | 评级 | 可由哪些选项直达 |\n|---|---|---|---|\n';
  Object.keys(D.endings).forEach(id => {
    const e = D.endings[id];
    const from = (endingFrom[id] || []).join('、') || (id === 'E01' || id === 'E02' || id === 'E03' ? 'N16 的 END 判定' : '—');
    md += '| ' + id + ' | ' + e.title + ' | ' + e.rank + ' | ' + from + ' |\n';
  });

  fs.writeFileSync(path.join(outDir, '分支明细.md'), md, 'utf8');
  console.log('docs/分支明细.md  ' + (Buffer.byteLength(md, 'utf8') / 1024).toFixed(1) + ' KB，边数 ' + i);
}

/* ================= 3. 章节内容总表 ================= */
{
  let md = '# 章节内容总表\n\n';
  md += '> 自动导出。总览 + 逐节点明细。\n\n';

  md += '## 总览\n\n';
  md += '| 章 | 标题 | 年份 | 地点 | 节点数 | 抉择数 | 幕 | 段 | 本章可收束结局 |\n';
  md += '|---|---|---|---|---|---|---|---|---|\n';
  D.chapters.forEach(ch => {
    const nodes = NODES.filter(id => D.nodes[id].chapter === ch.n);
    const choices = nodes.reduce((a, id) => a + D.nodes[id].choices.length, 0);
    const beats = nodes.reduce((a, id) => a + D.nodes[id].beats.length, 0);
    const paras = nodes.reduce((a, id) => a + D.nodes[id].beats.reduce((b, x) => b + x.length, 0), 0);
    const ends = new Set();
    nodes.forEach(id => D.nodes[id].choices.forEach(c => c.next.forEach(nd => {
      if (D.endings[nd.to]) ends.add(nd.to);
    })));
    md += '| ' + ch.n + ' | ' + ch.title + ' | ' + ch.year + ' | ' + ch.place + ' | ' +
      nodes.length + ' | ' + choices + ' | ' + beats + ' | ' + paras + ' | ' +
      ([...ends].join(' ') || '—') + ' |\n';
  });

  const total = {
    nodes: NODES.length,
    choices: NODES.reduce((a, id) => a + D.nodes[id].choices.length, 0),
    beats: NODES.reduce((a, id) => a + D.nodes[id].beats.length, 0),
    paras: NODES.reduce((a, id) => a + D.nodes[id].beats.reduce((b, x) => b + x.length, 0), 0)
  };
  md += '| **合计** | | | | **' + total.nodes + '** | **' + total.choices + '** | **' + total.beats + '** | **' + total.paras + '** | ' + Object.keys(D.endings).length + ' 个结局 |\n';

  md += '\n## 逐节点\n\n';
  D.chapters.forEach(ch => {
    md += '### 第' + CNUM(ch.n) + '章　' + ch.title + '\n\n';
    md += '| 序 | 节点 | 地点 | 职能 | 幕 | 段 | 选项 | 令 | 可收束 |\n';
    md += '|---|---|---|---|---|---|---|---|---|\n';
    NODES.filter(id => D.nodes[id].chapter === ch.n).forEach(id => {
      const n = D.nodes[id];
      const paras = n.beats.reduce((a, x) => a + x.length, 0);
      const tier = tierName(nodeTier(n));
      const ends = new Set();
      n.choices.forEach(c => c.next.forEach(nd => { if (D.endings[nd.to]) ends.add(nd.to); }));
      md += '| ' + n.order + ' | ' + n.title + ' | ' + n.place + ' | ' + (PURPOSE[id] || '') + ' | ' +
        n.beats.length + ' | ' + paras + ' | ' + n.choices.length + ' | ' + tier + ' | ' +
        ([...ends].join(' ') || '—') + ' |\n';
    });
    md += '\n';
  });

  md += '## 属性影响汇总\n\n';
  md += '| 节点 | 选项 | 类型 | 变化 |\n|---|---|---|---|\n';
  NODES.forEach(id => {
    D.nodes[id].choices.forEach(c => {
      md += '| ' + id + ' | ' + c.key + ' | ' + tierName(nodeTier(D.nodes[id])) + ' | ' + fmtEffects(c.effects) + ' |\n';
    });
  });

  fs.writeFileSync(path.join(outDir, '章节内容总表.md'), md, 'utf8');
  console.log('docs/章节内容总表.md  ' + (Buffer.byteLength(md, 'utf8') / 1024).toFixed(1) + ' KB');
}

/* ================= 4. 结局一览 ================= */
{
  let md = '# 结局一览\n\n';
  md += '| ID | 结局 | 评级 | 类型 | 触发提示 | 直达自 |\n|---|---|---|---|---|---|\n';
  const rank = { S: 0, A: 1, B: 2, C: 3, D: 4 };
  Object.keys(D.endings).sort((a, b) => rank[D.endings[a].rank] - rank[D.endings[b].rank]).forEach(id => {
    const e = D.endings[id];
    md += '| ' + id + ' | ' + e.title + ' | ' + e.rank + ' | ' + e.kind + ' | ' + e.hint + ' | ' +
      ((endingFrom[id] || []).join('、') || 'N16 判定') + ' |\n';
  });
  md += '\n## 各结局终局文本\n\n';
  Object.keys(D.endings).forEach(id => {
    const e = D.endings[id];
    md += '### ' + id + '　' + e.title + '　[' + e.rank + ']\n\n';
    e.text.forEach(p => { md += p + '\n\n'; });
    md += '> 「' + e.epitaph + '」\n\n';
  });
  fs.writeFileSync(path.join(outDir, '结局一览.md'), md, 'utf8');
  console.log('docs/结局一览.md  ' + (Buffer.byteLength(md, 'utf8') / 1024).toFixed(1) + ' KB');
}