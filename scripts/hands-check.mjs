// 双手动画验收：真实浏览器里逐帧测指尖落点、指长、键帽同步。node scripts/hands-check.mjs <outDir> [baseUrl]
import { chromium } from '@playwright/test';

const out = process.argv[2] ?? 'hands-shots';
const base = process.argv[3] ?? 'http://localhost:5173/kids-typing/';
const VIEWPORTS = [
  ['1280x720', 1280, 720],
  ['1920x1080', 1920, 1080],
  ['phone-landscape', 844, 390],
];
const TEXT = 'fj a; qp 1-= `t\\] Az ?/';

async function setup(page) {
  await page.clock.install();
  await page.goto(base);
  // 暂停假时钟：之后只有 runFor 推进时间，逐帧结果可复现
  await page.clock.pauseAt(Date.now() + 1000);
  await page.clock.runFor(800);
  if (await page.locator('.pcard').count()) {
    await page.locator('.pcard').first().click();
    await page.clock.runFor(500);
    const start = page.getByRole('button', { name: '开始 →' });
    if (await start.count()) await start.click();
  }
  // 新档案会异步进入 0-1，等它落定再切到加练页
  for (let i = 0; i < 40 && !(await page.locator('.pbar .title').count()); i++) {
    await page.clock.runFor(100);
    await page.waitForTimeout(50);
  }
  await page.waitForTimeout(300);
  await page.evaluate(
    async ([text, url]) => {
      const m = await import(url);
      m.app.route = { name: 'drill', text, weak: ['f'] };
    },
    [TEXT, STATE_URL],
  );
  await page.clock.runFor(500);
  await page.locator('.pbar .title', { hasText: '加练' }).waitFor();
  await page.keyboard.press('Space');
  await page.clock.runFor(400);
  // 页面的淡入是 CSS 动画，走真实时间
  await page.waitForTimeout(700);
}

/** 每只手每根手指：指尖（指甲中心）、指根中点、可见长度；以及所有键的矩形与 --press。 */
function measure() {
  const fingers = [];
  for (const svg of document.querySelectorAll('.hands svg')) {
    const hand = svg.dataset.hand;
    for (const g of svg.querySelectorAll('.fg')) {
      const kind = g.querySelector('linearGradient').id.split('-').pop();
      const nailEl = g.querySelector('.nail');
      const nail = nailEl.getBoundingClientRect();
      // 指甲上三个点两两的屏幕距离：刚体旋转时不变
      const nm = nailEl.getScreenCTM();
      const nl = nailEl.getTotalLength();
      const np = [0, 0.33, 0.66].map((k) =>
        new DOMPoint(
          nailEl.getPointAtLength(k * nl).x,
          nailEl.getPointAtLength(k * nl).y,
        ).matrixTransform(nm),
      );
      const chords = [
        [0, 1],
        [1, 2],
        [0, 2],
      ].map(([i, j]) => Math.hypot(np[i].x - np[j].x, np[i].y - np[j].y));
      const line = g.querySelector('.finger-line');
      const m = line.getScreenCTM();
      const pt = (p) => {
        const q = new DOMPoint(p.x, p.y).matrixTransform(m);
        return { x: q.x, y: q.y };
      };
      const a = pt(line.getPointAtLength(0));
      const b = pt(line.getPointAtLength(line.getTotalLength()));
      const baseP = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const tip = { x: nail.x + nail.width / 2, y: nail.y + nail.height / 2 };
      fingers.push({
        hand,
        kind,
        tip,
        chords,
        length: Math.hypot(tip.x - baseP.x, tip.y - baseP.y),
        striking: g.classList.contains('striking'),
      });
    }
  }
  const keys = {};
  for (const k of document.querySelectorAll('.k[data-code]')) {
    const r = k.getBoundingClientRect();
    keys[k.dataset.code] = {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      press: Number(k.style.getPropertyValue('--press') || 0),
    };
  }
  return { fingers, keys };
}

const FINGER = {
  KeyF: ['L', 'index'],
  KeyJ: ['R', 'index'],
  KeyA: ['L', 'pinky'],
  Semicolon: ['R', 'pinky'],
  KeyQ: ['L', 'pinky'],
  KeyP: ['R', 'pinky'],
  Digit1: ['L', 'pinky'],
  Minus: ['R', 'pinky'],
  Equal: ['R', 'pinky'],
  Backquote: ['L', 'pinky'],
  KeyT: ['L', 'index'],
  Backslash: ['R', 'pinky'],
  BracketRight: ['R', 'pinky'],
  BracketLeft: ['R', 'pinky'],
  Backspace: ['R', 'pinky'],
  Tab: ['L', 'pinky'],
  Enter: ['R', 'pinky'],
  ShiftLeft: ['L', 'pinky'],
  ShiftRight: ['R', 'pinky'],
  KeyZ: ['L', 'pinky'],
  Slash: ['R', 'pinky'],
  Space: ['R', 'thumb'],
  Digit5: ['L', 'index'],
  Digit6: ['R', 'index'],
  Digit0: ['R', 'pinky'],
  Digit9: ['R', 'ring'],
  Digit8: ['R', 'middle'],
  Digit2: ['L', 'ring'],
  Digit3: ['L', 'middle'],
  Digit4: ['L', 'index'],
  Digit7: ['R', 'index'],
};

const report = [];
const browser = await chromium.launch();
// 开发服务器热更新后模块地址带 ?t=，先用一个普通页面找到 state 模块实际加载的地址（假时钟会遮住性能记录）
const STATE_URL = await (async () => {
  const p = await browser.newPage();
  await p.goto(base);
  await p.waitForTimeout(1000);
  const url = await p.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .find((n) => n.includes('/src/ui/state.svelte.ts')),
  );
  await p.close();
  return url;
})();
for (const [name, w, h] of process.env.ONLY_COMBO
  ? []
  : process.env.ONLY_1280
    ? VIEWPORTS.slice(0, 1)
    : VIEWPORTS) {
  for (const zoom of name === '1280x720' ? (process.env.ONLY_1280 ? [1] : [0.9, 1, 1.5]) : [1]) {
    const page = await browser.newPage({
      viewport: { width: Math.round(w / zoom), height: Math.round(h / zoom) },
      deviceScaleFactor: zoom,
    });
    await setup(page);
    // 关掉演示干扰：静止截图前先测量
    const rest = await page.evaluate(measure);
    const restLen = Object.fromEntries(rest.fingers.map((f) => [f.hand + f.kind, f]));
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/${name}@${zoom}-rest.png` });
    const tag = `${name}@${zoom}`;
    // 逐键：按下后逐帧（16ms）跑完整个动作，记录接触帧
    const shot = new Set();
    for (const code of Object.keys(FINGER)) {
      const [hand, kind] = FINGER[code];
      await page.keyboard.down(code === 'Space' ? ' ' : code);
      let firstPress = -1,
        worstLen = 0,
        nailDiff = 0,
        inKey = false;
      for (let f = 0; f < 30; f++) {
        await page.clock.runFor(8);
        const m = await page.evaluate(measure);
        const fg = m.fingers.find((x) => x.hand === hand && x.kind === kind);
        worstLen = Math.max(
          worstLen,
          ...m.fingers.map((x) => Math.abs(x.length / restLen[x.hand + x.kind].length - 1)),
        );
        nailDiff = Math.max(
          nailDiff,
          ...m.fingers.flatMap((x) =>
            x.chords.map((c, i) => Math.abs(c / restLen[x.hand + x.kind].chords[i] - 1)),
          ),
        );
        const k = m.keys[code];
        if (firstPress < 0 && k.press > 0) {
          firstPress = f;
          inKey =
            fg.tip.x > k.left && fg.tip.x < k.right && fg.tip.y > k.top && fg.tip.y < k.bottom;
        }
        if (
          zoom === 1 &&
          name === '1280x720' &&
          k.press >= 0.4 &&
          !shot.has(code) &&
          shot.add(code) &&
          ['KeyF', 'Backspace', 'Digit5', 'Space'].includes(code) &&
          f < 30
        ) {
          await page.waitForTimeout(250);
          await page.screenshot({ path: `${out}/${name}-press-${code}.png` });
        }
      }
      await page.keyboard.up(code === 'Space' ? ' ' : code);
      await page.clock.runFor(400);
      report.push({
        tag,
        code,
        firstPressFrame: firstPress,
        inKey,
        worstLenPct: +(worstLen * 100).toFixed(2),
        nailAreaPct: +(nailDiff * 100).toFixed(1),
      });
    }
    await page.close();
  }
}

// Shift 组合 + 连敲逐帧 + 演示
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await setup(page);
  // 演示：等待 1s 不按键
  await page.clock.runFor(700);
  const demoFrames = [];
  for (let i = 0; i < 6; i++) {
    await page.clock.runFor(200);
    demoFrames.push(
      await page.evaluate(() => ({
        demo: !!document.querySelector('.hands.demo'),
        tag: !!document.querySelector('.demo-tag'),
        press: document.querySelector('.k[data-code="KeyF"]').style.getPropertyValue('--press'),
        progress: document.querySelector('.pbar')?.textContent,
      })),
    );
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${out}/demo-${i}.png` });
  }
  report.push({ demoFrames });
  const timeline = [];
  for (let i = 0; i < 40; i++) {
    await page.clock.runFor(200);
    timeline.push(
      await page.evaluate(
        () =>
          (document.querySelector('.hands.demo') ? 'D' : '.') +
          (document.querySelector('.veil.on') ? 'V' : ''),
      ),
    );
  }
  report.push({ timeline: timeline.join('') });
  const cursorBefore = await page.evaluate(
    () => document.querySelector('.text, .textarea')?.textContent,
  );
  // 再等下一轮演示，播到一半时按键：立刻中断
  const isDemo = () => page.evaluate(() => !!document.querySelector('.hands.demo'));
  for (let i = 0; i < 60 && (await isDemo()); i++) await page.clock.runFor(100);
  for (let i = 0; i < 60 && !(await isDemo()); i++) await page.clock.runFor(100);
  await page.clock.runFor(600);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/demo-mid.png` });
  report.push({
    demoTag: await page.evaluate(() => {
      const t = document.querySelector('.demo-tag');
      if (!t) return null;
      const r = t.getBoundingClientRect();
      const cs = getComputedStyle(t);
      return {
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        pos: cs.position,
        op: cs.opacity,
        vis: cs.visibility,
      };
    }),
  });
  const demoing = await page.evaluate(() => !!document.querySelector('.hands.demo'));
  await page.keyboard.press('f');
  await page.clock.runFor(16);
  const afterKey = await page.evaluate(() => !!document.querySelector('.hands.demo'));
  report.push({ demo: { demoingBeforeKey: demoing, demoingAfterKey: afterKey, cursorBefore } });
  // 连敲 j a ; q p，约 10 键/秒，逐帧截图
  let frame = 0;
  for (const c of ['j', ' ', 'a', ';', ' ', 'q', 'p']) {
    await page.keyboard.press(c === ' ' ? 'Space' : c);
    for (let t = 0; t < 100; t += 25) {
      await page.clock.runFor(25);
      await page.waitForTimeout(250);
      await page.screenshot({
        path: `${out}/burst-${String(frame++).padStart(2, '0')}.png`,
        clip: { x: 0, y: 330, width: 1280, height: 390 },
      });
    }
  }
  await page.clock.runFor(1000);
  // Shift 组合：A（左手 a + 右 Shift）
  for (const c of ' 1-= `t\\] ') {
    await page.keyboard.press(c === ' ' ? 'Space' : c);
    await page.clock.runFor(120);
  }
  await page.clock.runFor(600);
  // 回到正确位置：把光标前的错误按掉不影响，这里只看手和键帽
  await page.keyboard.down('ShiftRight');
  const shiftOnly = [];
  for (let t = 0; t < 60; t += 10) {
    await page.clock.runFor(10);
    shiftOnly.push(
      await page.evaluate(
        () =>
          document.querySelector('.k[data-code="ShiftRight"]').style.getPropertyValue('--press') ||
          '0',
      ),
    );
  }
  report.push({ shiftOnly: shiftOnly.join(' ') });
  await page.keyboard.press('KeyA');
  const shiftState = [];
  for (let t = 0; t < 140; t += 10) {
    await page.clock.runFor(10);
    shiftState.push(
      await page.evaluate(() => {
        const k = (c) =>
          Number(
            document.querySelector(`.k[data-code="${c}"]`).style.getPropertyValue('--press') || 0,
          );
        return `${k('ShiftRight').toFixed(2)}/${k('KeyA').toFixed(2)}`;
      }),
    );
    if (t === 80) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${out}/shift-A.png` });
    }
  }
  await page.keyboard.up('ShiftRight');
  await page.clock.runFor(400);
  report.push({ shiftState });

  // 长按 Shift 1.5 秒：一直压着，期间 rAF 停止；松开后键帽和手都复位
  const pressOf = (c) =>
    page.evaluate(
      (c) =>
        document.querySelector(`.k[data-code="${c}"]`).style.getPropertyValue('--press') || '0',
      c,
    );
  await page.keyboard.down('ShiftLeft');
  await page.clock.runFor(1500);
  const heldPress = await pressOf('ShiftLeft');
  await page.keyboard.up('ShiftLeft');
  await page.clock.runFor(400);
  report.push({
    longShift: {
      heldPress,
      afterRelease: await pressOf('ShiftLeft'),
      striking: await page.evaluate(() => document.querySelectorAll('.fg.striking').length),
    },
  });

  // 快速松 Shift：Shift 按下 → 20ms 后按 P → 10ms 后松 Shift，画面上 Shift 要压到 P 按下之后
  await page.keyboard.down('ShiftLeft');
  await page.clock.runFor(20);
  await page.keyboard.press('KeyP');
  await page.clock.runFor(10);
  await page.keyboard.up('ShiftLeft');
  const quick = [];
  for (let t = 0; t < 200; t += 10) {
    await page.clock.runFor(10);
    quick.push(
      `${(+(await pressOf('ShiftLeft'))).toFixed(2)}/${(+(await pressOf('KeyP'))).toFixed(2)}`,
    );
  }
  report.push({ quickShift: quick.join(' ') });

  // 同手换指：Backspace 后 100ms 按 J，逐帧量右手四指指尖，找最大单帧位移
  const tips = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('svg[data-hand="R"] .fg .nail')].map((n) => {
        const r = n.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      }),
    );
  await page.keyboard.press('Backspace');
  let last = await tips();
  let maxStep = 0;
  for (let t = 0; t < 500; t += 8) {
    if (t === 96) await page.keyboard.press('KeyJ');
    await page.clock.runFor(8);
    const cur = await tips();
    cur.forEach((p, i) => {
      const step = Math.hypot(p[0] - last[i][0], p[1] - last[i][1]);
      if (step > 40)
        report.push({ jump: { t, finger: i, step: +step.toFixed(1), from: last[i], to: p } });
      maxStep = Math.max(maxStep, step);
    });
    last = cur;
  }
  report.push({ backspaceThenJ: { maxStepPx: +maxStep.toFixed(1) } });
  await page.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
