/* proofread.js —— 文本一致性检查（标点、引号、空格、异名、称谓） */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
new vm.Script(fs.readFileSync(path.join(root, 'src/data.js'), 'utf8')).runInContext(ctx);
const D = ctx.window.LSM_DATA;

const all = [];
Object.values(D.nodes).forEach(n => {
  n.beats.forEach(b => b.forEach(s => all.push({ s, from: n.id })));
  all.push({ s: n.prompt, from: n.id });
  n.choices.forEach(ch => {
    all.push({ s: ch.text, from: n.id + ch.key });
    ch.next.forEach(nd => {
      nd.outcome.forEach(b => b.forEach(s => all.push({ s, from: n.id + ch.key })));
      if (nd.brief) all.push({ s: nd.brief, from: n.id + ch.key });
    });
  });
});
Object.values(D.endings).forEach(e => {
  e.text.forEach(s => all.push({ s, from: e.id }));
  all.push({ s: e.epitaph, from: e.id });
});

const checks = [
  ['重复句号', x => /。。/.test(x)],
  ['重复逗号', x => /，，/.test(x)],
  ['半角逗号后接汉字', x => /,[\u4e00-\u9fff]/.test(x)],
  ['半角句号后接汉字', x => /\.[\u4e00-\u9fff]/.test(x)],
  ['半角叹号或问号', x => /[!?]/.test(x)],
  ['半角括号', x => /[()]/.test(x)],
  ['中文弯引号', x => /[“”]/.test(x)],
  ['正文阿拉伯数字', x => /\d/.test(x)],
  ['连续空格', x => /\s{2,}/.test(x)],
  ['「后紧跟空格', x => /「 /.test(x)],
  ['」前有空格', x => / 」/.test(x)]
];

let fails = 0;
console.log('文本片段 ' + all.length + ' 条\n');

checks.forEach(([name, fn]) => {
  const hits = all.filter(o => fn(o.s));
  if (hits.length) {
    fails += hits.length;
    console.log('✗ ' + name + '：' + hits.length);
    hits.slice(0, 5).forEach(h => console.log('    [' + h.from + '] ' + h.s.slice(0, 60)));
  } else {
    console.log('✓ ' + name);
  }
});

/* 引号配对 */
let unbalanced = 0;
all.forEach(o => {
  const a = (o.s.match(/「/g) || []).length;
  const b = (o.s.match(/」/g) || []).length;
  const c2 = (o.s.match(/『/g) || []).length;
  const d2 = (o.s.match(/』/g) || []).length;
  if (a !== b || c2 !== d2) {
    unbalanced++;
    if (unbalanced <= 5) console.log('✗ 引号不配对 [' + o.from + '] ' + o.s.slice(0, 60));
  }
});
console.log(unbalanced ? '✗ 引号配对：' + unbalanced + ' 处' : '✓ 引号配对');

/* 异名混用 */
const pairs = [['魏征', '魏徵'], ['尉迟敬德', '尉迟恭'], ['李建成', '建成'], ['李元吉', '元吉']];
console.log('');
pairs.forEach(([a, b]) => {
  const ca = all.reduce((x, o) => x + (o.s.split(a).length - 1), 0);
  const cb = all.reduce((x, o) => x + (o.s.split(b).length - 1), 0);
  const note = ca && cb ? '（并存，属正常称谓层次）' : '';
  console.log('· ' + a + ' ' + ca + '　' + b + ' ' + cb + ' ' + note);
});

if (fails || unbalanced) {
  console.log('\n需修复 ' + (fails + unbalanced) + ' 处');
  process.exit(1);
} else {
  console.log('\n文本检查通过');
}