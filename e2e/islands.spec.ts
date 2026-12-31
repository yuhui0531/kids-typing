// PC 海岛闯关从家庭地图进入，同名成员按档案 ID 切换。by AI.Coding
import { expect, test, type Page } from '@playwright/test';
import { challengeTracks } from '../src/activities/islands/challenges';
import { islandNames } from '../src/activities/islands/content';
import { LESSONS } from '../src/content/lessons';
import { backgroundEffects } from '../src/engine/background-effects';
import { islandCostumes } from '../src/ui/art/island-mascots';
import { islandPalette } from '../src/ui/art/island-palette';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const memberMenu = (page: Page) => page.locator('.member-trigger');
const otherMembers = (page: Page) => page.getByRole('group', { name: '家庭成员' });
const previewHat = (page: Page) => page.locator('.fitting-preview [data-head="straw-hat"]');
const sequence = (page: Page) => page.locator('[aria-label="练习内容"] b');
const firstIslandText = (difficulty: number, level: number) =>
  challengeTracks[difficulty]![0]!.levels[level]![1];
const activeKey = (page: Page) => page.locator('[aria-label="练习内容"] [aria-current="step"]');
const label = (key: string) => (key === ' ' ? '空格' : key);
const keyDelay = 90;
const pressed = (page: Page, name: string) =>
  expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');

/** 从头像菜单按档案 ID 选择同名成员，等待新档案接管页面。 */
async function switchChild(page: Page, memberId: string) {
  const child = memberMenu(page);
  await expect(child).toBeEnabled();
  if ((await child.getAttribute('data-member-id')) !== memberId) {
    await child.click();
    // 多人家庭在头像第一层直接选人，无需先进入外观编辑。
    await otherMembers(page).locator(`button[data-member-id="${memberId}"]`).click();
  }
  await expect(child).toHaveAttribute('data-member-id', memberId);
}

async function openFitting(page: Page) {
  await button(page, /^试衣间$/).click();
  await expect(page.getByRole('heading', { name: '试衣间', exact: true })).toBeVisible();
  await expect(button(page, /小八衣橱/)).toHaveCount(0);
  await expect(button(page, /^(轻松|进阶|开始闯关)$/)).toHaveCount(0);
}

async function applyOutfit(page: Page) {
  await button(page, '应用搭配').click();
  await expect(page.locator('.fitting footer > [role="status"]')).toHaveText(/已为.*应用搭配/);
}

async function openLobby(page: Page, locked = false) {
  await button(page, '海岛闯关').click();
  await expect(page.getByRole('heading', { name: '海岛闯关', exact: true })).toBeVisible();
  await expect(button(page, '开始闯关')).toBeEnabled({ enabled: !locked });
}

/** 等待当前成员的通关历史加载，既检查可玩状态，也检查锁定提示。 */
async function expectSecondLevel(page: Page, unlocked: boolean) {
  await expect(button(page, '开始闯关')).toBeEnabled();
  const second = button(page, /^第 2 关/);
  await expect(second).toBeEnabled({ enabled: unlocked });
  if (!unlocked) await expect(second).toHaveAccessibleName(/未解锁/);
  await expect(button(page, /^第 3 关.*未解锁/)).toBeDisabled();
}

/** 与正课一致，左右手都要显示，并由当前目标改变按键和食指的高亮。 */
async function expectHands(page: Page, code: 'KeyF' | 'KeyJ') {
  const keyboard = page.locator('.island-game .kb');
  const hands = keyboard.locator('.hands');
  await expect(hands.locator('svg[data-hand="L"]')).toBeVisible();
  await expect(hands.locator('svg[data-hand="R"]')).toBeVisible();
  const side = code === 'KeyF' ? 'L' : 'R';
  await expect(hands.locator(`svg[data-hand="${side}"] .fg.homekey.on`)).toBeVisible();
  await expect(keyboard.locator('.k.target')).toHaveAttribute('data-code', code);
}

/** 缩放前后校验双手阴影与透视遮罩；如有方向提示，需与手影共用阴影。 */
async function expectHandShadows(page: Page) {
  const hands = page.locator('.island-game .hands svg[data-hand]');
  await expect
    .poll(() =>
      hands.evaluateAll((svgs) =>
        svgs.map((svg) => {
          const filter = svg.querySelector('defs > filter');
          const shadow = filter?.firstElementChild;
          const drawing = svg.querySelector(':scope > g[filter]');
          if (
            !filter ||
            shadow?.localName !== 'feDropShadow' ||
            !drawing ||
            drawing.getAttribute('filter') !== `url(#${filter.id})` ||
            !drawing.querySelector(':scope > g[mask]') ||
            [...svg.querySelectorAll('.guide')].some((guide) => guide.parentElement !== drawing) ||
            getComputedStyle(svg).filter !== 'none'
          )
            return null;
          const { width, height } = svg.getBoundingClientRect();
          const [blurX, blurY] = (shadow.getAttribute('stdDeviation') ?? '')
            .split(/\s+/)
            .map(Number);
          const sx = width / 240;
          const sy = height / 300;
          return [
            sx * Number(shadow.getAttribute('dx')),
            sy * Number(shadow.getAttribute('dy')),
            sx * blurX!,
            sy * blurY!,
          ].map((value) => Math.round(value * 1000) / 1000);
        }),
      ),
    )
    .toEqual([
      [3, 6, 2, 2],
      [3, 6, 2, 2],
    ]);
}

/** 检查地图实际采用的配色，单独恢复原装也应保留关卡和入口。 */
async function expectMap(page: Page, island: number | null) {
  await expect(page.locator('#map .node.cur')).toContainText('1-2');
  await expect(button(page, /^试衣间$/)).toBeVisible();
  await expect(button(page, /小八衣橱/)).toHaveCount(0);
  await expect(button(page, '海岛闯关')).toBeVisible();
  if (island === null) await expect(page.locator('#map .sea:not(.themed)')).toBeVisible();
  else await expect(page.locator('#map .sea.themed')).toHaveCSS('--sea', islandPalette(island).sea);
}

/** 与主线冒烟用例一样完成引导和 1-1，让本机及服务端都能验证解锁条件。 */
async function unlock(page: Page) {
  await expect(page.getByText('先学坐姿和手型')).toBeVisible();
  await page.keyboard.press('Space');
  for (const id of ['0-2', '0-3']) {
    await expect(page.locator('.pbar .title')).toContainText(id);
    await page.keyboard.press('Space');
    await page.keyboard.type(LESSONS.find((lesson) => lesson.id === id)!.text);
  }
  await expect(page.locator('.node.cur')).toContainText('1-1');
  await page.keyboard.press('Space');
  const skip = button(page, /^跳过$/);
  const ready = page.getByText('两根食指按住 F 和 J', { exact: true });
  await expect(skip.or(ready)).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await expect(ready).toBeVisible();
  await page.keyboard.down('KeyF');
  await page.keyboard.down('KeyJ');
  await expect(page.getByText('松开就开始！')).toBeVisible();
  await page.keyboard.up('KeyF');
  await page.keyboard.up('KeyJ');
  await expect(page.locator('#practice:not([inert])')).toBeVisible();
  await expect(page.locator('#practice .kb')).toHaveAttribute('data-mechanical', '0');
  // 正课只为附近会用到的键帽准备变换。
  await expect(page.locator('#practice .k.target')).toHaveCSS('will-change', 'transform');
  await expect(page.locator('#practice .k[data-code="KeyQ"]')).toHaveCSS('will-change', 'auto');
  await expect(page.locator('#practice .stage .mascot')).toHaveCSS(
    '--mascot-body',
    islandCostumes[0]!.body,
  );
  for (;;) {
    const text = await page
      .locator('.line .ch')
      .evaluateAll((chars) =>
        chars.map((cell) => (cell.classList.contains('sp') ? ' ' : cell.textContent)).join(''),
      );
    expect(text.length).toBeGreaterThan(0);
    const more = await page.locator('.next-page').textContent();
    await page.keyboard.type(text, { delay: keyDelay });
    if (!more) break;
  }
  await expect(page.locator('#result')).toContainText('新关卡解锁');
  await page.keyboard.press('Escape');
  await expectMap(page, 0);
}

/** 共用同一个测试家庭，先检查单人入口，再添加两名同名、不同头像的新成员。 */
async function family(page: Page) {
  // 本机测试服务模拟一个独立家庭网络，与同库运行的主线用例分开计数。
  await page.route(/^http:\/\/localhost:\d+\/api\//, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-real-ip': '192.0.2.17' } }),
  );
  await page.goto('./');
  await page.getByRole('tab', { name: '注册新家庭' }).click();
  await page.getByLabel('家庭名称').fill('海岛测试家庭');
  const account = `isle${Date.now()}`;
  await page.getByLabel(/账号/).fill(account);
  await page.getByLabel(/新密码/).fill('e2e-password-1');
  await page.getByLabel('再输一次').fill('e2e-password-1');
  await button(page, /^注册$/).click();
  await page.getByPlaceholder('4 位数字').fill('1234');
  await button(page, '下一步').click();
  await button(page, '我记好了').click();
  const ids: string[] = [];
  for (const [i, avatar] of ['小熊', '小猫', '小狐狸'].entries()) {
    if (i > 0) {
      await memberMenu(page).click();
      await button(page, /^切换账号$/).click();
      await button(page, '新的小伙伴').click();
      await expect(button(page, /^小熊，家人正在使用$/)).toBeDisabled();
    }
    await button(page, new RegExp(`^${avatar}$`)).click();
    await page.getByLabel('名字（可不填）').fill('小海');
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/members') && response.request().method() === 'POST',
    );
    await button(page, '开始 →').click();
    const response = await saved;
    expect(response.status()).toBe(201);
    ids.push((await response.json()).id);
    await unlock(page);
    if (i === 0) {
      await openLobby(page);
      await expect(button(page, new RegExp(`^(${islandNames.join('|')})$`))).toHaveCount(12);
      await expect(button(page, /^第 \d+ 关/)).toHaveCount(12);
      await expectSecondLevel(page, false);
      await expect(button(page, '家庭接力')).toHaveCount(0);
      await button(page, /地图/).click();
      await expect(page.locator('#map')).toBeVisible();
    }
  }
  expect(new Set(ids).size).toBe(3);
  await openFitting(page);
  return { ids, account };
}

/** 题面只显示 12 键。对照当前目标分段敲入完整题目，错键不会推进目标。 */
async function completeIsland(page: Page, text: string, { offset = 0, mistakes = 0 } = {}) {
  const progress = page.getByRole('progressbar', { name: '已完成按键' });
  await expect(progress).toHaveAttribute('aria-valuemax', String(text.length));
  if (text.length >= 100)
    await expect(page.locator('[aria-label="分段进度"] > span')).toHaveCount(4);
  // 首次出错后再连错一次，验证重复敲错也会扣命中率。
  const extraErrors = mistakes > 1 ? 1 : 0;
  const input = [...text].map((key, i) => {
    if (i >= mistakes) return key;
    const wrong = key === 'd' ? 'j' : 'd';
    return wrong.repeat(i === 0 ? 1 + extraErrors : 1) + key;
  });
  const checkPosition = async (index: number) => {
    await expect(progress).toHaveAttribute('aria-valuenow', String(index));
    await expect(activeKey(page)).toHaveText(label(text[index]!));
  };
  let index = offset;
  for (; index + 10 < text.length; index += 10) {
    await checkPosition(index);
    await page.keyboard.type(input.slice(index, index + 10).join(''), { delay: keyDelay });
  }
  // 最后一组按键前才监听上传，避免长关卡把响应等待时间耗完。
  await checkPosition(index);
  const [response] = await Promise.all([
    page.waitForResponse((response) => {
      const req = response.request();
      return (
        req.method() === 'POST' &&
        req.url().endsWith('/api/sync') &&
        req.postDataJSON()?.records?.some((r: { refId: string }) => r.refId === 'islands')
      );
    }),
    page.keyboard.type(input.slice(index).join(''), { delay: keyDelay }),
  ]);
  const record = response
    .request()
    .postDataJSON()
    .records.find((r: { refId: string }) => r.refId === 'islands');
  expect(record).toMatchObject({
    activityVer: 2,
    targetChars: text.length,
    firstTryCorrect: text.length - mistakes,
    extraErrors,
    score: Math.floor((100 * text.length) / (text.length + mistakes + extraErrors)),
  });
  expect((await response.json()).accepted).toContainEqual({
    memberId: record.memberId,
    clientId: record.clientId,
    ver: record.ver,
  });
  return record.memberId as string;
}

/** 回练只包含本局按错的目标键，每个练两遍，不会跳关或领到通关奖励。 */
async function reviewMissed(page: Page, missed: string, memberId: string) {
  await button(page, /错键回练/).click();
  const text = missed.repeat(2);
  await expect(sequence(page)).toHaveText([...text].map(label));
  expect(await completeIsland(page, text)).toBe(memberId);
  await expect(button(page, '重练原关')).toBeVisible();
  await expect(button(page, '下一关')).toHaveCount(0);
  await expect(page.locator('.logbook .awards .coins, .logbook .awards .stars')).toHaveCount(0);
  await button(page, '回海岛').click();
}

test('从单人海岛到同名三人独立换装、闯关和家庭接力', async ({ page, browser }) => {
  test.setTimeout(360_000);
  const { ids, account } = await family(page);
  await expect(page.locator('.outfits .outfit')).toHaveCount(12);
  await expect(button(page, /^机甲坞$/)).toBeInViewport({ ratio: 0.98 });
  const child = memberMenu(page);
  await expect(child).toHaveAttribute('data-member-id', ids[2]!);
  await child.click();
  const options = otherMembers(page).getByRole('button');
  await expect(options).toHaveCount(2);
  expect(
    new Set(
      [await child.innerText(), ...(await options.allTextContents())].map((label) => label.trim()),
    ).size,
  ).toBe(3);
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  // 未购买的付费套装可在试衣间预览，余额不足时退出不改变实际穿搭。
  await button(page, /^星灯礁$/).click();
  await expect(page.locator('.kb')).toHaveAttribute('data-mechanical', '3');
  await expect(page.locator('.quote')).toContainText(/还差\s*\d+\s*枚贝壳币/);
  await expect(button(page, '去练习攒币')).toBeVisible();
  await expect(button(page, /^(购买并应用|应用搭配)$/)).toHaveCount(0);
  // 大图复用场景尺寸，货架缩略图仍按自己的尺寸静态绘制。只试穿，不应用。
  await button(page, /^小岛$/).click();
  await page.getByRole('tab', { name: '背景特效' }).click();
  await expect(page.locator('.fitting-preview .particle-container')).toHaveCSS(
    'container-type',
    'size',
  );
  const preview = page.locator('.fitting-preview .scene > .background-effect');
  for (const { id, name } of backgroundEffects) {
    const item = page.getByRole('button', { name, exact: true });
    await expect(item.locator('.background-effect.thumbnail')).toHaveCSS('container-type', 'size');
    await item.click();
    await expect(preview).toHaveAttribute('data-effect', id);
    await expect(preview).toHaveCSS('container-type', 'normal');
    await expect(preview).toHaveCSS('isolation', 'isolate');
  }
  await button(page, /地图/).click();
  await expectMap(page, 0);
  await openFitting(page);
  await pressed(page, '晴帆港');
  await expect(button(page, /^极光湾$/).locator('.price')).toContainText('免费');
  await button(page, /^极光湾$/).click();
  await button(page, '目标键 · 薄荷青').click();
  await applyOutfit(page);
  await button(page, /地图/).click();
  await expectMap(page, 1);

  // 已穿极光湾套装也要从晴帆港开始。锁岛只能预览，往返试衣间仍保留选择。
  await openLobby(page);
  await expect(child).toHaveAttribute('data-member-id', ids[2]!);
  await pressed(page, '晴帆港');
  await pressed(page, '轻松');
  await button(page, /^进阶$/).click();
  await expectSecondLevel(page, false);
  await button(page, /^极光湾$/).click();
  await expect(button(page, /^第 1 关.*未解锁/)).toBeDisabled();
  await expect(button(page, '开始闯关')).toBeDisabled();
  await expect(button(page, '家庭接力')).toBeDisabled();
  await openFitting(page);
  await pressed(page, '极光湾');
  await expect(page.locator('.model .mascot')).toHaveCSS('--mascot-body', islandCostumes[1]!.body);
  await openLobby(page, true);
  await pressed(page, '极光湾');
  await pressed(page, '进阶');
  await button(page, /^晴帆港$/).click();
  await expectSecondLevel(page, false);
  await button(page, '开始闯关').click();
  const keys = sequence(page);
  const easy = firstIslandText(0, 0);
  const advanced = firstIslandText(1, 0);
  expect(advanced.length).toBeGreaterThanOrEqual(140);
  expect(easy.length).toBeGreaterThanOrEqual(100);
  await expect(keys).toHaveText([...advanced.slice(0, 12)].map(label));
  await expect(page.locator('.island-game .kb')).toHaveAttribute('data-mechanical', '1');
  expect(await completeIsland(page, advanced)).toBe(ids[2]);
  await expect(page.getByRole('img', { name: '本局 3 星' })).toBeVisible();
  await expect(page.locator('.logbook .coins .shell-coin')).toBeVisible();
  await expect(page.locator('.logbook .coins')).toHaveText(/\+\d+ 贝壳币/);
  await button(page, '回海岛').click();
  await expect(button(page, /^第 1 关.*已完成/)).toBeVisible();
  await expectSecondLevel(page, true);
  await button(page, /^轻松$/).click();
  await expectSecondLevel(page, false);
  await button(page, /地图/).click();
  await expectMap(page, 1);
  await openLobby(page);
  await pressed(page, '晴帆港');
  await pressed(page, '进阶');

  // 从闯关打开试衣间后更换成员，返回地图，不带回上一个孩子的海岛和难度。
  await openFitting(page);
  await switchChild(page, ids[0]!);
  await pressed(page, '晴帆港');
  await button(page, /^极光湾$/).click();
  await button(page, '目标键 · 蜜桃粉').click();
  await applyOutfit(page);
  await switchChild(page, ids[1]!);
  await pressed(page, '晴帆港');
  await switchChild(page, ids[2]!);
  await pressed(page, '极光湾');
  await pressed(page, '目标键 · 薄荷青');
  await switchChild(page, ids[0]!);
  await pressed(page, '极光湾');
  await pressed(page, '目标键 · 蜜桃粉');

  await button(page, /^晴帆港$/).click();
  await applyOutfit(page);
  // 第一个孩子用 1-1 的奖励购买草帽，同一笔换上免费键盘。原标签页要同步两种穿戴。
  const secondTab = await page.context().newPage();
  await secondTab.goto('./');
  await openFitting(secondTab);
  await expect(memberMenu(secondTab)).toHaveAttribute('data-member-id', ids[0]!);
  await button(secondTab, /^键盘$/).click();
  await button(secondTab, /^冰晶蓝$/).click();
  await button(secondTab, /^小八$/).click();
  await secondTab.getByRole('tab', { name: '头顶' }).click();
  await button(secondTab, /^草帽$/).click();
  await expect(previewHat(secondTab)).toBeVisible();
  await expect(previewHat(page)).toHaveCount(0);
  await button(secondTab, /^购买并应用$/).click();
  const purchase = secondTab.getByRole('dialog');
  await expect(purchase).toContainText('草帽');
  await purchase.getByRole('button', { name: '确认购买', exact: true }).click();
  await expect(purchase).toBeHidden();
  await expect(page.locator('.kb')).toHaveAttribute('data-mechanical', '1');
  await expect(previewHat(page)).toBeVisible();
  await secondTab.close();
  await page.bringToFront();
  await button(page, /地图/).click();
  await expectMap(page, 0);
  await openLobby(page);
  await pressed(page, '晴帆港');
  await pressed(page, '轻松');
  await expectSecondLevel(page, false);
  // 选关和局内都必须提供横纵两个方向的尺寸，供全幅粒子的 cqw/cqh 使用。
  await expect(page.locator('.scene-box > .particle-container')).toHaveCSS(
    'container-type',
    'size',
  );
  await button(page, '开始闯关').click();
  await expect(page.locator('.sea-view > .particle-container')).toHaveCSS('container-type', 'size');
  await expect(page.locator('.kb')).toHaveAttribute('data-mechanical', '1');
  await expect(keys).toHaveText([...easy.slice(0, 12)].map(label));
  await expectHands(page, 'KeyF');
  await expectHandShadows(page);
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 1024, height: 640 });
  await expectHandShadows(page);
  await page.setViewportSize(viewport);
  await expectHandShadows(page);
  // 轻松首关只用 F、J，尚未敲到的 J 也应提前准备，暂停时释放。
  const pressKeys = () =>
    page
      .locator('.island-game .k')
      .evaluateAll((keys) =>
        keys
          .filter((key) => getComputedStyle(key).willChange === 'transform')
          .map((key) => key.getAttribute('data-code')),
      );
  await expect.poll(pressKeys).toEqual(['KeyF', 'KeyJ']);
  await page.keyboard.type(easy[0]!, { delay: keyDelay });
  await expectHands(page, 'KeyJ');
  await button(page, '暂停并存档').click();
  await expect.poll(pressKeys).toEqual([]);
  await button(page, '回海岛').click();
  await expect(button(page, /继续上次练习/)).toBeVisible();
  await switchChild(page, ids[1]!);
  await expect(button(page, /继续上次练习/)).toHaveCount(0);
  await switchChild(page, ids[0]!);
  await button(page, /继续上次练习/).click();
  await expect(keys.nth(1)).toHaveAttribute('aria-current', 'step');
  await expectHands(page, 'KeyJ');
  await expect.poll(pressKeys).toEqual(['KeyF', 'KeyJ']);
  await button(page, '这局重来').click();
  await button(page, '从头再来').click();
  await expect(keys.first()).toHaveAttribute('aria-current', 'step');
  await expectHands(page, 'KeyF');
  // 八处错键集中在第一段，整关超过 90% 仍须重练。重复错键也要记入证据。
  expect(await completeIsland(page, easy, { mistakes: 8 })).toBe(ids[0]);
  await expect(button(page, '再试一次')).toBeVisible();
  await expect(button(page, '下一关')).toHaveCount(0);
  await expect(page.locator('.logbook .breakdown .low')).toContainText('第 1 段');
  await expect(page.locator('.logbook .coins')).toHaveCount(0);
  await reviewMissed(page, 'fj', ids[0]!);
  await expectSecondLevel(page, false);
  await expect(button(page, /^第 1 关.*已完成/)).toHaveCount(0);
  await button(page, '开始闯关').click();
  expect(await completeIsland(page, easy, { mistakes: 1 })).toBe(ids[0]);
  await expect(button(page, '下一关')).toBeVisible();
  await expect(page.getByRole('img', { name: '本局 2 星' })).toBeVisible();
  await reviewMissed(page, 'f', ids[0]!);
  await expect(button(page, /第 1 关.*已完成/)).toBeVisible();
  await expectSecondLevel(page, true);
  await button(page, /^第 2 关/).click();
  await button(page, '家庭接力').click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(3);
  await button(page, '开始接力').click();
  // 接力中途先去完成另一局，仍能找回原队伍和按键位置。
  const easyRelay = firstIslandText(0, 1);
  const advancedRelay = firstIslandText(1, 1);
  await expect(activeKey(page)).toHaveText(label(easyRelay[0]!));
  await page.keyboard.type(easyRelay[0]!, { delay: keyDelay });
  await button(page, '暂停并存档').click();
  await button(page, '回海岛').click();
  await expect(button(page, /继续接力/)).toBeVisible();
  await button(page, /第 1 关.*已完成/).click();
  await button(page, '开始闯关').click();
  await expect(keys.first()).toHaveText('f');
  expect(await completeIsland(page, easy)).toBe(ids[0]);
  await expect(page.getByRole('img', { name: '本局 3 星' })).toBeVisible();
  await button(page, '回海岛').click();
  await button(page, /继续接力/).click();
  await expect(keys.nth(1)).toHaveAttribute('aria-current', 'step');
  const team: string[] = [];
  for (let leg = 1; leg <= 3; leg++) {
    await expect(page.getByText(`家庭接力 · 第 ${leg} / 3 棒`)).toBeVisible();
    // 由出发成员解锁第二关，未独立通关的队员也能按自己的难度接棒。
    const difficulty = await page.locator('.island-game .sign strong').innerText();
    const text = difficulty === '进阶' ? advancedRelay : easyRelay;
    const member = await completeIsland(page, text, { offset: leg === 1 ? 1 : 0 });
    expect(difficulty).toBe(member === ids[2] ? '进阶' : '轻松');
    team.push(member);
    await button(page, leg === 3 ? /回到.*小海/ : /交给.*小海/).click();
    if (leg < 3) {
      // 交给下一位时仍停留在成绩页，接棒空格只用于确认，不进入按键记录。
      const ready = button(page, /我准备好了，接棒/);
      await expect(ready).toBeFocused();
      await expect(activeKey(page)).toHaveCount(0);
      if (leg === 1) {
        await page.keyboard.press('Escape');
        await expect(ready).toHaveCount(0);
        await button(page, /交给.*小海/).click();
        await expect(ready).toBeFocused();
      }
      await page.keyboard.press('Space');
      await expect(sequence(page).first()).toHaveAttribute('aria-current', 'step');
    }
  }
  expect(team[0]).toBe(ids[0]);
  expect(new Set(team)).toEqual(new Set(ids));
  await expect(child).toHaveAttribute('data-member-id', ids[0]!);
  await button(page, '贴纸册').click();
  const album = page.getByRole('dialog', { name: '贴纸册' });
  await expect(album).toContainText('家庭星 1 / 12');
  await expect(album.getByRole('button', { name: /晴帆港.*★/ })).toBeVisible();

  // 新设备登录，验证偏好、个人关卡、家庭星都来自真实同步结果。
  const device = await browser.newContext();
  try {
    const other = await device.newPage();
    await other.goto('./');
    await other.getByLabel(/账号/).fill(account);
    await other.getByLabel('登录密码').fill('e2e-password-1');
    await button(other, /^登录$/).click();
    await expect(other.locator('.kid:not(.add)')).toHaveCount(3);
    await other.locator('.kid:not(.add)').first().click();
    await openFitting(other);
    // 同名档案中只有第一位买过草帽，跨设备也按成员保留穿戴和收藏。
    await switchChild(other, ids[0]!);
    await expect(previewHat(other)).toBeVisible();
    await button(other, /^我的收藏$/).click();
    await expect(button(other, /^草帽$/)).toBeVisible();
    // 第二位始终没有保存过搭配，既有档案在新设备上也应采用晴帆港。
    await switchChild(other, ids[1]!);
    await expect(previewHat(other)).toHaveCount(0);
    await button(other, /^我的收藏$/).click();
    await expect(button(other, /^草帽$/)).toHaveCount(0);
    await expect(other.locator('.kb')).toHaveAttribute('data-mechanical', '0');
    await expect(other.locator('.model .mascot')).toHaveCSS(
      '--mascot-body',
      islandCostumes[0]!.body,
    );
    await switchChild(other, ids[2]!);
    await expect(other.locator('.kb')).toHaveAttribute('data-mechanical', '1');
    await pressed(other, '目标键 · 薄荷青');
    await button(other, /地图/).click();
    await expectMap(other, 1);
    await openLobby(other);
    await pressed(other, '进阶');
    await pressed(other, '晴帆港');
    await expect(button(other, /^第 1 关.*已完成/)).toBeVisible();
    await expectSecondLevel(other, true);
    await expect(button(other, /^第 2 关.*已完成/)).toHaveCount(0);
    await button(other, /^轻松$/).click();
    await expectSecondLevel(other, false);
    await expect(button(other, /第 1 关.*已完成/)).toHaveCount(0);
    await switchChild(other, ids[1]!);
    await expectSecondLevel(other, false);
    await switchChild(other, ids[0]!);
    await expect(button(other, /^第 1 关.*已完成.*3 星/)).toBeVisible();
    await expectSecondLevel(other, true);
    await button(other, '贴纸册').click();
    await expect(other.getByRole('dialog')).toContainText('家庭星 1 / 12');
  } finally {
    await device.close();
  }

  await page.bringToFront();
  await album.getByRole('button', { name: '关闭' }).click();
  await openFitting(page);
  await expect(previewHat(page)).toBeVisible();
  await button(page, '恢复原装').click();
  await expect(previewHat(page)).toHaveCount(0);
  await expect(page.locator('.fitting footer > [role="status"]')).toContainText('正在试穿原装');
  await expect(page.locator('.fitting footer .summary')).toHaveText(/原装键盘.*经典小八/);
  await expect(page.locator('.kb:not([data-mechanical])')).toBeVisible();
  // 放弃预览后原档案仍穿着冰晶蓝。再次选择并应用才会真正还原。
  await openLobby(page);
  await openFitting(page);
  await expect(page.locator('.kb')).toHaveAttribute('data-mechanical', '1');
  await expect(previewHat(page)).toBeVisible();
  await button(page, '恢复原装').click();
  await applyOutfit(page);
  await openLobby(page);
  await expect(button(page, /第 1 关.*已完成/)).toBeVisible();
  await button(page, /地图/).click();
  await expectMap(page, null);
  await openFitting(page);
  await expect(page.locator('.kb:not([data-mechanical])')).toBeVisible();
  await expect(previewHat(page)).toHaveCount(0);
  await button(page, /^我的收藏$/).click();
  await expect(button(page, /^草帽$/)).toBeVisible();
  await switchChild(page, ids[2]!);
  await pressed(page, '极光湾');
});
