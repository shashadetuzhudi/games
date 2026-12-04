/* build.js —— 把 src/ 打成两个可分发的单文件：
     1. 通用版（响应式，桌面 + 手机自适应）
     2. 手机版（手机布局常驻，不依赖宽度判断）
   注意：所有 replace 必须用函数形式，字符串替换值里的 $$ 会被当转义。 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const tpl = read('index.html');
const css = read('src/style.css');
const mobile = read('src/mobile.css');
const data = read('src/data.js');
const engine = read('src/engine.js');

const LINK_BLOCK =
  '<link rel="stylesheet" href="src/style.css">\n' +
  '<link rel="stylesheet" href="src/mobile.css" media="(max-width:720px)">';

const TARGETS = [
  {
    file: '李世民-加冕之前.html',
    title: '李世民：加冕之前',
    mode: 'responsive'
  },
  {
    file: '李世民-加冕之前-手机版.html',
    title: '李世民：加冕之前（手机版）',
    mode: 'mobile'
  }
];

function styleBlock(mode) {
  if (mode === 'mobile') {
    // 手机版：手机规则常驻，不包媒体查询
    return '<style>\n' + css + '\n\n' + mobile + '\n</style>';
  }
  // 通用版：手机规则只在窄屏生效
  return '<style>\n' + css + '\n@media (max-width:720px){\n' + mobile + '\n}\n</style>';
}

let failed = false;

TARGETS.forEach(t => {
  let out = tpl
    .replace('<title>李世民：加冕之前（开发版）</title>', () => '<title>' + t.title + '</title>')
    .replace(LINK_BLOCK, () => styleBlock(t.mode))
    .replace('<script src="src/data.js"></script>', () => '<script>\n' + data + '\n</script>')
    .replace('<script src="src/engine.js"></script>', () => '<script>\n' + engine + '\n</script>');

  if (t.mode === 'mobile') {
    out = out.replace('<html lang="zh-CN">', () => '<html lang="zh-CN" data-device="mobile">');
  }

  const outDir = path.join(root, 'dist');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, t.file), out, 'utf8');

  const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
  const dirty = /src\/(style|mobile)\.css|src\/data\.js|src\/engine\.js|<link rel="stylesheet"/.test(out);
  console.log((dirty ? '✗ ' : '✓ ') + t.file + '  ' + kb + ' KB  [' + t.mode + ']');
  if (dirty) failed = true;
});

if (failed) {
  console.error('构建失败：仍有外部引用未内联');
  process.exit(1);
}
console.log('完成：通用版 + 手机版');