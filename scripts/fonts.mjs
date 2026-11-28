// 生成 src/fonts.css：只引用界面实际用到的字符所在的站酷快乐体分片，以及 Andika / Baloo 2 的拉丁子集。
// 用法：node scripts/fonts.mjs        重新生成
//       node scripts/fonts.mjs --check  检查是否最新（npm test 会跑）

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'src/fonts.css');
const FS = '../node_modules/@fontsource';

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** 界面源码里出现的全部非 ASCII 字符 */
function usedChars() {
  const files = walk(join(ROOT, 'src')).filter(
    (f) => /\.(svelte|ts)$/.test(f) && !f.endsWith('.test.ts'),
  );
  const set = new Set();
  for (const f of [...files, join(ROOT, 'index.html')])
    for (const ch of readFileSync(f, 'utf8'))
      if (ch.codePointAt(0) > 0x7f) set.add(ch.codePointAt(0));
  return set;
}

function inRange(range, cps) {
  return range.split(',').some((r) => {
    const [a, b] = r.trim().replace(/^U\+/i, '').split('-');
    const lo = parseInt(a, 16);
    const hi = b ? parseInt(b, 16) : lo;
    for (const cp of cps) if (cp >= lo && cp <= hi) return true;
    return false;
  });
}

function build() {
  const cps = usedChars();
  const css = readFileSync(join(ROOT, 'node_modules/@fontsource/zcool-kuaile/400.css'), 'utf8');
  const blocks = css.split('/* ').filter((b) => b.includes('@font-face'));
  const kept = blocks.filter((b) => {
    const m = b.match(/unicode-range:\s*([^;]+);/);
    return m && (b.includes('-latin-') || inRange(m[1], cps));
  });
  const face = (b) =>
    '/* ' +
    b
      .replace(
        /url\(\.\/files\/([^)]+)\.woff2\) format\('woff2'\), url\([^)]+\) format\('woff'\)/,
        `url(${FS}/zcool-kuaile/files/$1.woff2) format('woff2')`,
      )
      .trim();
  const latin = (pkg, w) => {
    const c = readFileSync(join(ROOT, `node_modules/@fontsource/${pkg}/latin-${w}.css`), 'utf8');
    return c
      .replace(
        /url\(\.\/files\/([^)]+)\.woff2\) format\('woff2'\), url\([^)]+\) format\('woff'\)/,
        `url(${FS}/${pkg}/files/$1.woff2) format('woff2')`,
      )
      .trim();
  };
  return [
    '/* 由 scripts/fonts.mjs 生成，勿手改。站酷快乐体只保留界面用到的字符所在分片。 */',
    latin('andika', 400),
    latin('andika', 700),
    latin('baloo-2', 600),
    latin('baloo-2', 800),
    ...kept.map(face),
    '',
  ].join('\n\n');
}

const css = build();
if (process.argv.includes('--check')) {
  let cur = '';
  try {
    cur = readFileSync(OUT, 'utf8');
  } catch {
    /* 不存在 */
  }
  if (cur !== css) {
    console.error('src/fonts.css 不是最新的：界面文字有变化，请运行 npm run fonts');
    process.exit(1);
  }
} else {
  writeFileSync(OUT, css);
  console.log(
    `已生成 src/fonts.css（站酷快乐体 ${css.split('zcool-kuaile/files').length - 1} 个分片）`,
  );
}
