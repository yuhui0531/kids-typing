// 冒烟测试：注册家庭 → 新建档案 → 走完 U0 → 完成 1-1 → 地图显示星级 → 刷新后数据仍在
import { expect, test, type Page } from '@playwright/test';
import { LESSONS } from '../src/content/lessons';

const text = (id: string) => LESSONS.find((l) => l.id === id)!.text;
/** delay：每个键之间等多少毫秒。太快的成绩服务端当可疑记录，不算进度 */
const press = async (page: Page, s: string, delay = 0) => {
  for (const c of s) {
    await page.keyboard.press(c === ' ' ? 'Space' : c);
    if (delay) await page.waitForTimeout(delay);
  }
};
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

async function newProfileThrough11(page: Page, delay = 0) {
  const account = await register(page);
  await page.locator('.kid').first().click();
  await page.getByRole('button', { name: '开始 →' }).click();

  // U0：0-1 坐姿（按空格）→ 0-2 按 F J → 0-3 按空格
  await expect(page.getByText('先学坐姿和手型')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('.pbar .title')).toContainText('0-2');
  await page.keyboard.press('Space');
  await press(page, text('0-2'));
  await expect(page.locator('.pbar .title')).toContainText('0-3');
  await page.keyboard.press('Space');
  await press(page, text('0-3'));

  // 地图：空格开始当前课 1-1
  await expect(page.locator('.node.cur')).toContainText('1-1');
  await page.keyboard.press('Space');
  await expect(page.locator('.pbar .title')).toContainText('1-1');
  await page.keyboard.press('Space');
  await press(page, text('1-1'), delay);
  return account;
}

test('新建档案 → 完成 1-1 → 星级保存', async ({ page }) => {
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toContainText('100%');
  await expect(page.locator('#result')).toContainText('新关卡解锁');
  await page.keyboard.press('Escape');
  const node = page.locator('.node', { hasText: '1-1' });
  await expect(node).toContainText('★★★');

  // 刷新后直接回到上次选的孩子的地图
  await page.reload();
  await expect(page.locator('.node', { hasText: '1-1' })).toContainText('★★★');
  await expect(page.locator('.node.cur')).toContainText('1-2');
});

test('字母雨：按错少一颗心，消 10 个升到第 2 关', async ({ page }) => {
  test.setTimeout(60_000);
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /游戏/ }).click();
  await page.getByRole('button', { name: /字母雨/ }).click();
  await page.keyboard.press('Space');
  const hud = page.locator('.pbar');
  await expect(hud).toContainText('❤️❤️❤️❤️❤️');
  await page.keyboard.press('x'); // 雨里没有 x
  await expect(hud).toContainText('❤️❤️❤️❤️🤍');
  for (let hit = 0; hit < 10;) {
    const d = page.locator('.drop:not(.pop)').first();
    await d.waitFor();
    await page.keyboard.press((await d.textContent())!.trim().toLowerCase());
    hit++;
    await page.waitForTimeout(50);
  }
  await expect(hud).toContainText('第 2 关');
});

test('两台设备：练完自动上传，另一台登录能看到，再练小八会播报', async ({ page, browser }) => {
  test.setTimeout(120_000);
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
  await page.keyboard.press('Space');
  await press(page, text('1-2'), HUMAN);
  await expect(page.locator('#result')).toContainText('成绩已存到云端');
  await b.locator('.me').click();
  await expect(b.getByRole('status')).toContainText('收到别的设备上的新练习');
});

test('窄屏地图可用键盘查看进步并打开家长区', async ({ page }) => {
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '我的进步' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#progress')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTitle('家长区').click();
  await expect(page.locator('#parent')).toBeVisible();
});
