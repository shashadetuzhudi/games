#!/usr/bin/env node
/**
 * 第二版命令行模拟器：只走抉择，忽略分镜，用来验证路线。
 *
 *   node tools/sim.js BBBCACADCBAC
 */

'use strict';

const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'data', 'story.js'), 'utf8');
const win = {};
new Function('window', src)(win);
const D = win.CTG_DATA;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function evalCond(c, stats) {
  if (!c) return true;
  if (c.all) return c.all.every((x) => evalCond(x, stats));
  const v = stats[c.stat] || 0;
  switch (c.op) {
    case '<=': return v <= c.value;
    case '>=': return v >= c.value;
    case '<': return v < c.value;
    case '>': return v > c.value;
    case '==': return v === c.value;
    default: return true;
  }
}

function play(keys) {
  const stats = {};
  Object.keys(D.stats).forEach((k) => { stats[k] = D.stats[k].initial; });
  const flags = {};
  let nodeId = D.meta.start;
  const log = [];

  for (const key of keys) {
    const node = D.nodes[nodeId];
    if (!node) return { error: `节点 ${nodeId} 不是抉择点`, stats, flags, log };
    const c = node.choices.find((x) => x.key === key);
    if (!c) return { error: `节点 ${nodeId} 没有选项 ${key}`, stats, flags, log };

    const edge = c.next.find((e) => evalCond(e.cond, stats)) || c.next[c.next.length - 1];

    Object.keys(c.effects || {}).forEach((k) => {
      stats[k] = clamp((stats[k] || 0) + c.effects[k], 0, 10);
    });
    Object.keys(c.flags || {}).forEach((k) => { if (c.flags[k]) flags[k] = true; });

    log.push(`${nodeId} --[${key}]--> ${edge.to}`);
    nodeId = edge.to;

    if (D.endings[nodeId]) return { ending: nodeId, stats, flags, log };
  }

  return { node: nodeId, stats, flags, log, unfinished: true };
}

const route = (process.argv[2] || '').replace(/[^A-D]/g, '');
if (!route) {
  console.log('用法: node tools/sim.js <路线，如 BBBCACADCBAC>');
  process.exit(1);
}

const res = play(route.split(''));

console.log('路线:', route.split('').join(' '));
console.log('---');
res.log.forEach((l) => console.log('  ' + l));

if (res.error) {
  console.log('---');
  console.log('错误:', res.error);
  process.exit(1);
}

console.log('---');
console.log('数值:', Object.keys(D.stats).map((k) => `${D.stats[k].name} ${res.stats[k]}`).join('  '));
const fl = Object.keys(res.flags);
if (fl.length) console.log('标签:', fl.join(', '));

if (res.ending) {
  const e = D.endings[res.ending];
  console.log(`结局: ${res.ending} 「${e.title}」 [${e.rank}] ${e.kind}`);
} else {
  console.log(`停在 ${res.node}「${D.nodes[res.node].title}」，路线未走完。`);
}