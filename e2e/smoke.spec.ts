// 冒烟测试：注册家庭 → 新建档案 → 走完 U0 → 完成 1-1 → 地图显示星级 → 刷新后数据仍在。by AI.Coding
import { expect, test, type Page } from '@playwright/test';
import { LESSONS } from '../src/content/lessons';
import { individualKeycaps } from '../src/engine/individual-keycaps';
import { emptyProgress } from '../src/engine/progress';

const text = (id: string) => LESSONS.find((l) => l.id === id)!.text;

/** 从头像菜单底部返回家庭选人页。 */
async function chooseMember(page: Page) {
  await page.locator('#map .member-trigger').click();
  await page.getByRole('button', { name: '切换账号', exact: true }).click();
  await expect(page.getByText('谁来练打字？')).toBeVisible();
}
/** delay：每个键之间等多少毫秒。太快的成绩服务端当可疑记录，不算进度 */
const press = async (page: Page, s: string, delay = 0) => {
  for (const c of s) {
    await page.keyboard.press(c === ' ' ? 'Space' : c);
    if (delay) await page.waitForTimeout(delay);
  }
};
/** 新键手影后，两个食指按住并松开才进入英文练习。 */
async function startEnglish(page: Page, warmup?: string) {
  const skip = page.getByRole('button', { name: '跳过', exact: true });
  const ready = page.getByText('两根食指按住 F 和 J', { exact: true });
  await expect(skip.or(ready)).toBeVisible();
  if (await skip.isVisible()) {
    if (warmup) await press(page, warmup);
    else await skip.click();
  }
  await expect(ready).toBeVisible();
  await page.keyboard.down('KeyF');
  await page.keyboard.down('KeyJ');
  await expect(page.getByText('松开就开始！')).toBeVisible();
  await page.keyboard.up('KeyF');
  await expect(page.getByText('松开就开始！')).toBeVisible();
  await page.keyboard.up('KeyJ');
  await expect(page.getByText('松开就开始！')).toBeHidden();
  await expect(page.locator('#practice:not([inert])')).toBeVisible();
}
// 按页面实际显示的题目逐页输入，和孩子看到的内容一致。
async function typeExercise(page: Page, delay = 0) {
  let typed = '';
  for (;;) {
    const line = page.locator('.line');
    const chars = await line
      .locator('.ch')
      .evaluateAll((cells) =>
        cells.map((cell) => (cell.classList.contains('sp') ? ' ' : cell.textContent)).join(''),
      );
    expect(chars.length).toBeGreaterThan(0);
    const hasNext = !!(await page.locator('.next-page').textContent());
    await press(page, chars, delay);
    typed += chars;
    if (!hasNext) return typed;
  }
}
const HUMAN = 130;

/** 注册一个新家庭 → 设 PIN → 记恢复码 → 进家庭；返回账号 */
async function register(page: Page) {
  const account = `e2e${Date.now()}${Math.floor(Math.random() * 1000)}`;
  await page.goto('./');
  await page.getByRole('tab', { name: '注册新家庭' }).click();
  await page.getByLabel('家庭名称').fill('测试家庭');
  await page.getByLabel(/账号/).fill(account);
  await page.getByLabel(/新密码/).fill(PASSWORD);
  await page.getByLabel('再输一次').fill(PASSWORD);
  await page.getByRole('button', { name: '注册' }).click();
  await page.getByPlaceholder('4 位数字').fill('1234');
  await page.getByRole('button', { name: '下一步' }).click();
  await page.getByRole('button', { name: '我记好了' }).click();
  return account;
}
const PASSWORD = 'e2e-password-1';

async function newProfileThrough11(page: Page, delay = HUMAN) {
  const account = await register(page);
  await page.locator('.kid').first().click();
  await page.getByRole('button', { name: '开始 →' }).click();
  await finishOrientation(page);

  // 地图：空格开始当前课 1-1
  await expect(page.locator('.node.cur')).toContainText('1-1');
  await page.keyboard.press('Space');
  await expect(page.locator('.pbar .title')).toContainText('1-1');
  await startEnglish(page, 'fffjjj');
  await typeExercise(page, delay);
  return account;
}

async function finishOrientation(page: Page) {
  // U0：0-1 坐姿（按空格）→ 0-2 按 F J → 0-3 按空格
  await expect(page.getByText('先学坐姿和手型')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('.pbar .title')).toContainText('0-2');
  await page.keyboard.press('Space');
  await press(page, text('0-2'));
  await expect(page.locator('.pbar .title')).toContainText('0-3');
  await page.keyboard.press('Space');
  await press(page, text('0-3'));
}

// 同一个预览区试穿键帽与头饰。只有确认购买或应用搭配后才写入当前孩子的档案。
async function checkFitting(page: Page) {
  const room = page.locator('.fitting');
  const enter = page.getByRole('button', { name: '试衣间', exact: true });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  const tab = (name: string) => room.getByRole('tab', { name, exact: true });
  const stage = room.locator('.fitting-preview');
  const stageHat = stage.locator('[data-head="straw-hat"]');
  const pink = stage.locator('[data-keycap="coral-pink"]');
  const hat = button('草帽');
  const balance = room.locator('.balance strong');
  const checkout = button('购买并应用');
  const dialog = room.getByRole('dialog');

  await expect(enter).toBeVisible();
  await expect(page.getByRole('button', { name: /小八衣橱/ })).toHaveCount(0);
  await enter.click();
  await expect(balance).toHaveText(/^\d+$/);
  await expect(room.locator('.balance .shell-coin')).toBeVisible();
  const before = Number(await balance.textContent());
  // 多行饰品需要保留插画高度，不能被货架压缩成只有十来像素的图标。
  await button('小八').click();
  for (const [part, item] of [
    ['领饰', '小围巾'],
    ['手持', '星星魔杖'],
  ] as const) {
    await tab(part).click();
    const art = button(item).locator('.art');
    await expect
      .poll(() => art.evaluate((node) => node.getBoundingClientRect().height))
      .toBeGreaterThanOrEqual(74);
  }
  await button('键盘').click();
  // 方向键按货架顺序循环，个性键帽有独立目录。
  await tab('键盘皮肤').press('ArrowLeft');
  await expect(tab('音效')).toBeFocused();
  await expect(button('水晶铃音')).toContainText('300');
  await tab('音效').press('ArrowLeft');
  await expect(tab('个性键帽')).toBeFocused();
  await expect(room.getByRole('tabpanel', { name: '个性键帽' }).getByRole('button')).toHaveCount(
    individualKeycaps.length,
  );
  await tab('个性键帽').press('ArrowLeft');
  await expect(tab('键帽')).toBeFocused();
  await button('珊瑚粉').click();
  await expect(pink).toBeVisible();
  await button('小八').click();
  await tab('头顶').click();
  await hat.press('Enter');
  await expect(hat).toBeFocused();
  await expect(hat).toHaveAttribute('aria-pressed', 'true');
  await expect(stageHat).toBeVisible();
  await expect(pink).toBeVisible();
  await hat.press('Space');
  await expect(hat).toHaveAttribute('aria-pressed', 'false');
  await expect(stageHat).toHaveCount(0);
  await expect(pink).toBeVisible();

  // 再点同一件可撤销试穿，取消心愿后也不扣币。
  await button('键盘').click();
  await tab('键帽').click();
  await button('珊瑚粉').click();
  await expect(pink).toHaveCount(0);
  await button('小八').click();
  await tab('头顶').click();
  await hat.click();
  await button('设为心愿').click();
  await button('取消心愿').click();
  await button('设为心愿').click();
  await expect(button('取消心愿')).toBeVisible();
  await button('我的收藏').click();
  const wish = room.getByRole('region', { name: '心愿装扮' });
  await expect(wish).toContainText('草帽');
  await expect(wish.getByRole('progressbar', { name: '心愿进度' })).toBeVisible();
  await expect(hat).toHaveCount(0);
  await expect(balance).toHaveText(String(before));

  await checkout.click();
  await expect(dialog).toContainText('草帽');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(checkout).toBeFocused();
  await checkout.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(checkout).toBeFocused();
  await expect(balance).toHaveText(String(before));
  await checkout.click();
  await dialog.getByRole('button', { name: '确认购买', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(balance).toHaveText(String(before - 30));
  await expect(stageHat).toBeVisible();
  await expect(wish).toHaveCount(0);
  await expect(hat).toBeVisible();

  // 试穿新套装时先展示它自带的头饰，撤销后恢复已购草帽。
  await page.reload();
  await enter.click();
  await expect(stageHat).toBeVisible();
  await button('极光湾').click();
  await expect(stageHat).toHaveCount(0);
  await button('撤销试穿').click();
  await expect(stageHat).toBeVisible();

  // 摘下要应用才会保存，单件仍在收藏，再穿不扣币。
  await button('小八').click();
  await tab('头顶').click();
  await expect(hat).toHaveAttribute('aria-pressed', 'true');
  await hat.click();
  await expect(stageHat).toHaveCount(0);
  await button('应用搭配').click();
  await expect(room.locator('footer > [role="status"]')).toHaveText(/已为.*应用搭配/);
  await button('地图').click();
  await enter.click();
  await button('我的收藏').click();
  await expect(hat).toBeVisible();
  await expect(stageHat).toHaveCount(0);
  await hat.click();
  await expect(stageHat).toBeVisible();
  await button('应用搭配').click();
  await expect(room.locator('footer > [role="status"]')).toHaveText(/已为.*应用搭配/);
  await expect(balance).toHaveText(String(before - 30));

  // 姿势货架要能实际绘制；付费姿势可试穿，免费姿势应用不扣币。
  await button('小八').click();
  await tab('姿势').click();
  await expect(button('八爪起舞')).toContainText('300');
  await button('八爪起舞').click();
  await expect(room.locator('.fitting-preview [data-pose="pose-dance"]')).toBeVisible();
  await button('挥手问好').click();
  await button('应用搭配').click();
  await expect(room.locator('footer > [role="status"]')).toHaveText(/已为.*应用搭配/);
  await expect(balance).toHaveText(String(before - 30));
}

/** 0 分也可保存，不能从大厅有没有最佳成绩推断是否计局。 */
async function rainStorage(page: Page) {
  return page.evaluate(async () => {
    const family = (await indexedDB.databases()).find((d) => d.name?.startsWith('kids-typing-f-'));
    if (!family?.name) throw new Error('找不到测试家庭库');
    const read = <T>(req: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const db = await read(indexedDB.open(family.name));
    try {
      const tx = db.transaction(['sessions', 'meta']);
      const [sessions, keys] = await Promise.all([
        read(tx.objectStore('sessions').getAll()),
        read(tx.objectStore('meta').getAllKeys()),
      ]);
      return {
        games: sessions
          .filter((s) => s.kind === 'game' && s.refId === 'rain:letters')
          .map((s) => ({ complete: s.complete, score: s.score })),
        drafts: keys.filter((key) => String(key).startsWith('rain:')).length,
      };
    } finally {
      db.close();
    }
  });
}

test('完成 1-1 后保存星级、收集珊瑚、购买装扮并玩字母雨', async ({ page }) => {
  test.setTimeout(90_000);
  await newProfileThrough11(page, HUMAN);
  await expect(page.locator('#result')).toContainText('100%');
  await expect(page.locator('#result')).toContainText('新关卡解锁');
  await expect(page.locator('#result .coins .shell-coin')).toBeVisible();
  await expect(page.locator('#result')).toContainText(/本局获得 [1-9]\d* 枚贝壳币/);
  await expect(page.getByRole('button', { name: '修补珊瑚' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.node', { hasText: '1-1' }).click();
  const replay = page.getByRole('dialog', { name: /1-1/ });
  await expect(replay.getByRole('button', { name: '进行打字' })).toBeVisible();
  await replay.getByRole('button', { name: '修补珊瑚' }).click();
  await startEnglish(page);
  // 加练与正课共用键盘，暂停时撤销提示，继续时按原题恢复。
  const practiceKey = page.locator('#practice .k[data-code="Space"]');
  await expect(practiceKey).toHaveCSS('will-change', 'transform');
  await page.keyboard.press('Escape');
  await expect(page.locator('#practice .k[style*="will-change"]')).toHaveCount(0);
  await page.getByRole('button', { name: '继续练习' }).click();
  await expect(practiceKey).toHaveCSS('will-change', 'transform');
  expect((await typeExercise(page, HUMAN)).split(' ')).toHaveLength(6);
  await expect(page.locator('#result')).toContainText('珊瑚修好啦');
  await page.keyboard.press('Escape');
  const node = page.locator('.node', { hasText: '1-1' });
  await expect(node).toContainText('★★★');

  // 刷新后直接回到上次选的孩子的地图
  await page.reload();
  await expect(page.locator('.node', { hasText: '1-1' })).toContainText('★★★');
  await expect(page.locator('.node.cur')).toContainText('1-2');
  await page.getByRole('button', { name: /勋章/ }).click();
  await expect(page.getByRole('region', { name: '珊瑚礁画卷' })).toContainText('1-1');
  await page.keyboard.press('Escape');
  await checkFitting(page);

  // 字母雨：入门关按错不扣心（只有漏掉才扣），消 10 个升到第 2 关，连击加分
  await page.getByRole('button', { name: '地图', exact: true }).click();
  await expect(page.locator('#map .captain [data-pose="pose-hello"]')).toBeVisible();
  await page.getByRole('button', { name: /游戏/ }).click();
  await page.getByRole('button', { name: /字母雨/ }).click();
  await expect(page.getByText('准备好了按')).toBeVisible();
  await page.keyboard.press('Space');
  // 读档期间爱心已经可见，但场地仍为 inert，此时按键不会记入本局。
  const rain = page.locator('#rain:not([inert])');
  const hud = rain.locator('.pbar');
  await expect(hud.getByRole('img', { name: '还剩 5 颗心' })).toBeVisible();
  // 只有时间流逝时，退出不能结算也不能留下暂停快照。
  await expect(page.locator('.drop').first()).toBeVisible();
  await page.keyboard.press('Escape');
  const pause = page.getByRole('dialog', { name: '休息一下' });
  await pause.getByRole('button', { name: '回游戏大厅' }).click();
  await expect(page.getByText('还没有最佳成绩，开始一局吧！')).toBeVisible();
  expect(await rainStorage(page)).toEqual({ games: [], drafts: 0 });
  await page.getByRole('button', { name: /字母雨/ }).click();
  await expect(page.getByText('准备好了按')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(hud.getByRole('img', { name: '还剩 5 颗心' })).toBeVisible();
  // 模拟页面级快捷搜索。游戏应在快捷键处理器之前取得答题字符。
  await page.evaluate(() => {
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'x' && !event.defaultPrevented) event.stopPropagation();
      },
      { once: true },
    );
  });
  await page.keyboard.press('x'); // 雨里没有 x
  await expect(hud.getByRole('button', { name: '结束并保存' })).toBeVisible();
  await expect(hud.getByRole('img', { name: '还剩 5 颗心' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pause.getByRole('button', { name: '结束并保存' })).toBeVisible();
  await expect.poll(() => rainStorage(page)).toEqual({ games: [], drafts: 1 });
  // 重新进入时先恢复暂停局，不能从准备页另开一局。
  await page.reload();
  await page.getByRole('button', { name: /游戏/ }).click();
  await page.getByRole('button', { name: /字母雨/ }).click();
  await expect(pause.getByRole('button', { name: '结束并保存' })).toBeVisible();
  const pausedTime = await page.locator('#rain .timer').innerText();
  await pause.getByRole('button', { name: '继续练习' }).click();
  // 续玩后等模拟时钟前进，避免与错键落在同一个 20ms 模拟步。
  await expect(hud.locator('.timer')).not.toHaveText(pausedTime);
  for (let hit = 1; hit <= 10; hit++) {
    const d = rain.locator('.drop').first();
    await d.waitFor();
    await page.keyboard.press((await d.textContent())!.trim().split(/\s+/)[0]!.toLowerCase());
    await expect(hud.locator('.rain-combo')).toHaveText(`连对 ${hit}`);
  }
  await expect(hud).toContainText('第 2 关');
  await expect(hud).toContainText('得分 15');
  await page.keyboard.press('Escape');
  await pause.getByRole('button', { name: '结束并保存' }).click();
  await expect(page.locator('#games .feature-best')).toContainText('最好 第 2 关 · 15 分');
  expect(await rainStorage(page)).toEqual({ games: [{ complete: true, score: 15 }], drafts: 0 });
});

function finishLessonOn(page: Page) {
  const title = page.locator('.pbar .title');
  return async (id: string) => {
    await expect(title).toContainText(id);
    await startEnglish(page);
    const prompt = await typeExercise(page);
    await expect(page.locator('#result')).toBeVisible();
    return prompt;
  };
}

/** 地图停在最近练习的岛；往后翻到当前课所在的岛。 */
async function showCurrent(page: Page) {
  const later = page.getByRole('button', { name: /后面的岛/ });
  while ((await page.locator('.node.cur').count()) === 0 && (await later.count()) > 0)
    await later.click();
}

const lessonsToFourthIsland = LESSONS.filter(
  (l) => l.unit >= 1 && l.unit <= 3 && l.kind === 'lesson' && l.id !== '1-1',
);

async function reachFourthIsland(page: Page) {
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toBeVisible();
  await page.context().setOffline(true);
  const next = page.getByRole('button', { name: /下一课/ });
  const finish = finishLessonOn(page);
  let original = '';
  for (const lesson of lessonsToFourthIsland) {
    await next.click();
    const prompt = await finish(lesson.id);
    if (lesson.id === '1-3') original = prompt;
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.node', { hasText: '3-5' })).toBeVisible();
  await showCurrent(page);
  await expect(page.locator('.node.cur')).toContainText('4-1');
  return original;
}

/** 用实际布局框检查最佳分与星级、课和计数的间距。 */
async function expectClearMapScores(page: Page) {
  const map = page.locator('#map');
  await expect(map.locator('.node .best').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(map.locator('.dock')).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      map.evaluate((root) => {
        const islands = root.querySelector('.isles')!.getBoundingClientRect();
        const clipped = [
          ...root.querySelectorAll('.node, .st, .lock-sign, .isle-count, .isle-gate'),
        ].filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.top < islands.top || rect.bottom > islands.bottom;
        });
        if (clipped.length)
          return clipped.map((el) => `地图遮挡：${el.closest('.node')?.id ?? el.textContent}`);
        const obstacles = [...root.querySelectorAll('.node, .st, .isle-count')];
        return [...root.querySelectorAll('.best')].flatMap((best) => {
          if (best.scrollWidth > best.clientWidth) return [`分数显示不全：${best.textContent}`];
          if (parseFloat(getComputedStyle(best).fontSize) < 11)
            return [`分数字号过小：${best.textContent}`];
          const r = best.getBoundingClientRect();
          return obstacles
            .filter((other) => {
              if (other === best.closest('.node')) return false;
              const b = other.getBoundingClientRect();
              return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
            })
            .map((other) => `${best.textContent} / ${other.textContent?.trim()}`);
        });
      }),
    )
    .toEqual([]);
}

test('进度在 4-1 时复习 1-3，连续进入 1-4、1-5，地图仍指向 4-1', async ({ page }) => {
  // CI 逐键跑完三座岛、两节复习课和最后的挑战。
  test.setTimeout(180_000);
  const original = await reachFourthIsland(page);
  const finish = finishLessonOn(page);
  const next = page.getByRole('button', { name: /下一课/ });
  const title = page.locator('.pbar .title');
  await page.getByRole('button', { name: /前面的岛/ }).click();
  for (const height of [600, 640, 719, 720]) {
    await page.setViewportSize({ width: 1024, height });
    await expectClearMapScores(page);
  }
  const limit = page.getByRole('dialog', { name: '请放大浏览器窗口' });
  await page.setViewportSize({ width: 1023, height: 768 });
  await expect(limit).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  await expect(limit).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(limit).toBeHidden();
  await expectClearMapScores(page);
  await page.locator('.node', { hasText: '1-3' }).click();
  await page.getByRole('dialog', { name: /1-3/ }).getByRole('button', { name: '进行打字' }).click();
  expect(await finish('1-3')).not.toBe(original);
  await page.getByRole('button', { name: /下一课 1-4/ }).click();
  await finish('1-4');
  await expect(next).toContainText('1-5');
  await page.keyboard.press('Space');
  await expect(title).toContainText('1-5');
  await startEnglish(page);
  await page.getByRole('button', { name: '← 地图' }).click();
  await expect(page.locator('.node', { hasText: '1-5' })).toBeVisible();
  await showCurrent(page);
  await expect(page.locator('.node.cur')).toContainText('4-1');
  await page.getByRole('button', { name: '今日挑战' }).click();
  await startEnglish(page);
  const challenge = await typeExercise(page);
  expect(challenge.length).toBeGreaterThanOrEqual(60);
  expect(challenge.length).toBeLessThanOrEqual(80);
  await expect(page.getByRole('heading', { name: '今日挑战 · 个人前三局' })).toBeVisible();
  await expect(page.locator('#result .ranks li.current')).toContainText('这一局');
  await expect(page.locator('#result')).toContainText('新纪录！');
});

/** 只补本用例离线测试家庭的先修课，重新选人让应用从数据库读取进度。 */
async function seedPostOfficeLessons(page: Page, lessonIds: string[]) {
  await page.evaluate(
    async ({ progress, lessonIds }) => {
      const familyDb = (await indexedDB.databases()).find((db) =>
        db.name?.startsWith('kids-typing-f-'),
      );
      if (!familyDb?.name) throw new Error('找不到测试家庭库');
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(familyDb.name!);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['profiles', 'progress'], 'readwrite');
        const members = tx.objectStore('profiles').getAllKeys();
        members.onsuccess = () => {
          for (const lessonId of lessonIds) {
            tx.objectStore('progress').put({ ...progress, profileId: members.result[0], lessonId });
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { progress: { ...emptyProgress(), stars: 1, firstPassedAt: Date.now() }, lessonIds },
  );
  await chooseMember(page);
  await page.locator('.kid:not(.add)').first().click();
  await expect(page.locator('#map')).toBeVisible();
}

test('漂流瓶邮局：短瓶先开放，长程可盖章续投，主线停在 4-1', async ({ page }) => {
  test.setTimeout(120_000);
  // 上一用例已逐键走完前三岛。这里保留真实建档和首课，把时间留给长程瓶逐字输入。
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toBeVisible();
  await page.context().setOffline(true);
  await page.keyboard.press('Escape');
  await seedPostOfficeLessons(
    page,
    lessonsToFourthIsland.map((l) => l.id),
  );
  await showCurrent(page);
  await expect(page.locator('.node.cur')).toContainText('4-1');
  await page.getByRole('button', { name: /漂流瓶邮局/ }).click();
  await expect(page.getByRole('button', { name: '短瓶', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: /长程瓶/ })).toBeDisabled();
  await page.getByRole('button', { name: '地图', exact: true }).click();
  await seedPostOfficeLessons(page, ['10-4']);
  await page.getByRole('button', { name: /漂流瓶邮局/ }).click();
  await page.getByRole('button', { name: '长程瓶', exact: true }).click();
  await page.getByRole('button', { name: '拆开漂流瓶 →' }).click();
  const stampPage = page.getByRole('button', { name: '盖章，继续下一页' });
  const input = page.locator('#post-input');
  const prompt = () => page.locator('.copy').getAttribute('aria-label');
  await expect(page.getByRole('heading', { name: '修复瓶里的英文地址' })).toBeVisible();
  const pages = async () =>
    Number((await page.locator('.page-count').innerText()).match(/\/ (\d+)/)![1]);
  const englishPages = await pages();
  expect(englishPages).toBeGreaterThan(3);
  const hands = page.locator('.key-guide svg[data-hand]');
  await expect(hands).toHaveCount(2);
  await expect(hands.first()).toBeInViewport();
  await expect(hands.last()).toBeInViewport();
  const two = page.locator('.key-guide [data-code="Digit2"]');
  await expect(two.locator('.upper')).toHaveText('@');
  await expect(two.locator('.lower')).toHaveText('2');
  await page.keyboard.down('Shift');
  await expect(two.locator('.primary-legend')).toHaveText('@');
  await page.keyboard.up('Shift');
  await expect(two.locator('.primary-legend')).toHaveText('2');
  await expect(input).toBeFocused();
  const firstPage = (await prompt())!;
  const spaceAt = firstPage.indexOf(' ');
  expect(spaceAt).toBeGreaterThan(0);
  const cells = page.locator('.copy > span');
  const positions = () =>
    page.locator('.copy').evaluate((copy) => {
      const box = copy.getBoundingClientRect();
      return [...copy.querySelectorAll(':scope > span')].map((el) => {
        const { x, y, width } = el.getBoundingClientRect();
        return [x - box.x, y - box.y, width];
      });
    });
  await page.locator('.office').evaluate(async (office) => {
    await document.fonts.ready;
    await Promise.all(office.getAnimations().map((a) => a.finished.catch(() => undefined)));
  });
  await expect(cells.nth(spaceAt)).toHaveClass(/space/);
  const before = await positions();
  await input.pressSequentially(firstPage.slice(0, spaceAt));
  await expect(page.locator('.k.target[data-code="Space"]')).toBeVisible();
  await expect(cells.nth(spaceAt)).toHaveClass(/current/);
  expect(await positions()).toEqual(before);
  await input.press('Space');
  await expect(cells.nth(spaceAt)).toHaveClass(/done/);
  expect(await positions()).toEqual(before);
  await input.pressSequentially(firstPage.slice(spaceAt + 1));
  await expect(stampPage).toBeVisible();
  await page.getByRole('button', { name: '地图', exact: true }).click();
  await page.getByRole('button', { name: /漂流瓶邮局/ }).click();
  for (let i = 1; i < englishPages; i++) {
    await stampPage.click();
    await input.pressSequentially((await prompt())!);
  }
  await expect(page.getByRole('heading', { name: '破译点心师的便签' })).toBeVisible();
  await expect(hands).toHaveCount(2);
  await expect(page.locator('.key-guide .k.target')).toHaveCount(0);
  const count = Number((await page.locator('.spelling-line b').innerText()).split('/')[1]);
  const chinese = (await prompt())!;
  const ime = await page.context().newCDPSession(page);
  await page.getByRole('button', { name: '提示这个音节' }).click();
  const firstSound = await page.locator('.sound-tip').innerText();
  await ime.send('Input.imeSetComposition', {
    text: firstSound,
    selectionStart: firstSound.length,
    selectionEnd: firstSound.length,
  });
  await expect(page.locator('.mail-meter progress')).toHaveAttribute('value', '0');
  await ime.send('Input.insertText', { text: '错' });
  await expect(page.locator('.hint')).toContainText(`请选「${chinese[0]}」`);
  await expect(page.locator('.mail-meter progress')).toHaveAttribute('value', '0');
  await ime.send('Input.imeSetComposition', {
    text: firstSound,
    selectionStart: firstSound.length,
    selectionEnd: firstSound.length,
  });
  await ime.send('Input.insertText', { text: chinese.slice(0, 2) });
  await expect(page.locator('.spelling-line b')).toHaveText(`3 / ${count}`);
  await expect(page.locator('.hint')).toBeEmpty();
  await ime.detach();
  for (let i = 2; i < count; i++) {
    if (await stampPage.isVisible()) await stampPage.click();
    await page.getByRole('button', { name: '提示这个音节' }).click();
    const syllable = await page.locator('.sound-tip').innerText();
    await input.pressSequentially(syllable + (i < count - 1 ? ' ' : ''));
  }
  const neighbors = page.locator('.neighbors button');
  const fields = (await neighbors.locator('small').allTextContents()).map((t) => t.split(' · '));
  const answer = fields.findIndex((row) =>
    row.every((v, k) => fields.filter((f) => f[k] === v).length === 3),
  );
  expect(answer).toBeGreaterThanOrEqual(0);
  await neighbors.nth((answer + 1) % 4).click();
  await expect(page.locator('.hint')).not.toBeEmpty();
  await neighbors.nth(answer).click();
  await page.getByRole('button', { name: /暖心回信/ }).click();
  await page.getByRole('button', { name: '看拼音' }).click();
  await expect(page.locator('.sound-tip')).toBeVisible();
  const replyPages = await pages();
  for (let i = 0; i < replyPages; i++) {
    if (i) await stampPage.click();
    await page.keyboard.insertText((await prompt())!);
  }
  await page.getByRole('button', { name: '盖章投递 ✉' }).click();
  await expect(page.getByLabel('3 颗星')).toBeVisible();
  await page.getByRole('button', { name: '地图', exact: true }).click();
  await showCurrent(page);
  await expect(page.locator('.node.cur')).toContainText('4-1');
  await page.getByRole('button', { name: '我的进步' }).click();
  await expect(page.locator('.mail-report summary')).toContainText('已送达 1 封');
});

test('两台设备：练完自动上传，另一台登录能看到，再练小八会播报；离线本局进家庭榜', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const account = await newProfileThrough11(page, HUMAN);
  await expect(page.locator('#result')).toContainText('成绩已存到云端');
  await page.keyboard.press('Escape');

  // 第二台设备登录同一个家庭：星星已经在了
  const b = await (await browser.newContext()).newPage();
  await b.goto('./');
  await b.getByLabel(/账号/).fill(account);
  await b.getByLabel('登录密码').fill(PASSWORD);
  await b.getByRole('button', { name: '登录', exact: true }).click();
  // 同步把这个家庭的孩子拉过来：直接选人，不是新建
  await expect(b.getByText('谁来练打字？')).toBeVisible();
  await b.locator('.kid:not(.add)').first().click();
  await expect(b.locator('.node', { hasText: '1-1' })).toContainText('★★★');
  await expect(b.getByRole('button', { name: /同步状态：已同步/ })).toBeVisible();

  // 第一台再练一节；第二台回到选人页时拉到，小八播报
  await page.keyboard.press('Space');
  await expect(page.locator('.pbar .title')).toContainText('1-2');
  await startEnglish(page);
  await typeExercise(page, HUMAN);
  await expect(page.locator('#result')).toContainText('成绩已存到云端');
  await chooseMember(b);
  await expect(b.locator('.notice[role="status"]')).toContainText('收到别的设备上的新练习');

  // 加第二个孩子后，本关家庭榜保留离线本局，补传后从队列刷新同步状态
  const result = page.locator('#result');
  await page.keyboard.press('Escape');
  await chooseMember(page);
  await page.getByRole('button', { name: '新的小伙伴' }).click();
  await expect(
    page.getByRole('button', { name: '小熊，家人正在使用', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '小猫', exact: true }).click();
  await page.getByLabel('名字（可不填）').fill('第二个孩子');
  await page.getByRole('button', { name: '开始 →' }).click();
  await finishOrientation(page);
  await chooseMember(page);
  await page.locator('.kid:not(.add)', { hasText: '小船员 1' }).click();
  await expect(page.locator('.node.cur')).toContainText('1-3');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: /继续上课/ }).click();
  await expect(page.locator('.pbar .title')).toContainText('1-3');
  await startEnglish(page);
  await typeExercise(page, HUMAN);
  const board = result.locator('.ranks');
  await expect(board.getByRole('heading')).toHaveText('本关家庭榜 · 各人最佳');
  await expect(board.locator('li.current')).toBeVisible();
  await expect(board).not.toContainText('待同步');
  await expect(result.locator('.score-total')).toContainText('待同步 · 联网后自动上传');
  let releasePull = () => {};
  const waitForUploadBadge = new Promise<void>((resolve) => (releasePull = resolve));
  await page.route('**/api/pull?*', async (route) => {
    await waitForUploadBadge;
    await route.continue();
  });
  try {
    await page.context().setOffline(false);
    await expect(result).toContainText('成绩已存到云端');
    await expect(board).not.toContainText('本局待同步');
  } finally {
    releasePull();
  }
});

test('极窄窗口放大后可用键盘查看进步并打开家长区', async ({ page }) => {
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('dialog', { name: '请放大浏览器窗口' })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: '我的进步' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#progress')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTitle('家长区').click();
  await expect(page.locator('#parent')).toBeVisible();
});
