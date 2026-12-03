// 冒烟测试：新建档案 → 走完 U0 → 完成 1-1 → 地图显示星级 → 刷新后数据仍在
import { expect, test, type Page } from '@playwright/test';
import { LESSONS } from '../src/content/lessons';

const text = (id: string) => LESSONS.find((l) => l.id === id)!.text;
const press = async (page: Page, s: string) => {
  for (const c of s) await page.keyboard.press(c === ' ' ? 'Space' : c);
};

async function newProfileThrough11(page: Page) {
  await page.goto('./');
  await page.locator('.pcard').first().click();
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
  await press(page, text('1-1'));
}

test('新建档案 → 完成 1-1 → 星级保存', async ({ page }) => {
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toContainText('100%');
  await expect(page.locator('#result')).toContainText('新关卡解锁');
  await page.keyboard.press('Escape');
  const node = page.locator('.node', { hasText: '1-1' });
  await expect(node).toContainText('★★★');

  await page.reload();
  await page.locator('.pcard').first().click();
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

test('家长导出的备份可原样导入，刷新后仍保留真实成绩', async ({ page }, info) => {
  await newProfileThrough11(page);
  await expect(page.locator('#result')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTitle('家长区').click();
  await page.getByLabel('PIN', { exact: true }).fill('1234');
  await page.getByPlaceholder('再输一次').fill('1234');
  await page.getByRole('button', { name: '确定', exact: true }).click();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出', exact: true }).click();
  const file = info.outputPath('backup.json');
  await (await downloading).saveAs(file);
  await page.locator('input[type=file]').setInputFiles(file);
  // 模拟 clear 已排队、写进度时才失败，验证界面保留所选文件，可直接重试。
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'progress') {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('写入失败', 'DataError');
      }
      return put.apply(this, args);
    };
  });
  await page.getByRole('button', { name: '确定导入' }).click();
  await expect(page.getByRole('alert')).toContainText('原数据已保留');
  await page.getByRole('button', { name: '确定导入' }).click();
  await expect(page.getByText('谁来练打字？')).toBeVisible();
  await page.reload();
  await page.locator('.pcard').first().click();
  await expect(page.locator('.node', { hasText: '1-1' })).toContainText('★★★');
  await expect(page.locator('.node.cur')).toContainText('1-2');
});

test('窄屏选档后可用键盘进我的进步，并点击地图上的家长入口', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  for (const name of ['小熊', '小猫', '小狐狸', '考拉']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeInViewport();
  }
  await page.getByRole('button', { name: '考拉', exact: true }).click();
  await page.getByRole('button', { name: '开始 →' }).click();
  await expect(page.locator('#practice')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '考拉', exact: true }).click();
  await page.getByRole('button', { name: '我的进步' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#progress')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTitle('家长区').click();
  await expect(page.getByLabel('PIN', { exact: true })).toBeVisible();
});
