// 本地验收：用临时 DATA_DIR 造 50 家庭 / 5000 条记录，启动 server 和 dev:admin。
// ADMIN_E2E=1 npx playwright test -c admin/playwright.config.ts，使用初始管理员 root，仅删除本次新建的家庭。by AI.Coding
import { expect, test } from '@playwright/test';
declare const process: { env: Record<string, string | undefined> };

test('管理员首次登录、概览、列表和家庭操作', async ({ page, request }, info) => {
  test.skip(process.env.ADMIN_E2E !== '1', '仅对本地临时库运行');
  test.setTimeout(90000);
  const base = 'http://localhost:5174';
  const familyName = '验收家庭 ' + Date.now();
  const register = await request.post(base + '/api/auth/register', {
    headers: { Origin: base },
    data: { familyName, account: 'qa' + Date.now(), password: 'family-test-password' },
  });
  expect(register.status()).toBe(201);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(base + '/admin/');
  await page.getByLabel('管理员账号').fill('root');
  await page.getByLabel('密码', { exact: true }).fill('not-the-initial-password');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('账号或密码不正确');
  await page.getByLabel('密码', { exact: true }).fill('initial-pass-1');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('heading', { name: '首次登录，请修改密码' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.getByLabel('当前密码').fill('initial-pass-1');
  await page.getByLabel('新密码', { exact: true }).fill('admin-e2e-changed');
  await page.getByLabel('确认新密码').fill('admin-e2e-changed');
  await page.getByRole('button', { name: '保存新密码' }).click();
  await expect(page.getByRole('heading', { name: '数据概览' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '学习效果趋势' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('dashboard-1280.png'), fullPage: true });
  await page.getByRole('button', { name: '近 30 天' }).click();
  await expect(page.getByRole('button', { name: '近 30 天' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('link', { name: /有效练习时长/ }).click();
  await expect(page.getByText(/总时长/)).toBeVisible();
  await expect(page.getByText(/概览卡片/)).toBeVisible();
  await expect(page.getByText(/当前列表汇总已变化/)).toHaveCount(0);
  const nav = page.getByRole('navigation');
  await nav.getByRole('link', { name: '成员管理' }).click();
  await page.getByRole('button', { name: '下一页' }).click();
  await expect(page.getByText(/第 2 \/ /)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/第 2 \/ /)).toBeVisible();
  const origin = page.locator('tbody .person').last();
  await origin.click();
  await expect(page.getByRole('heading', { name: '按键熟练度' })).toBeVisible();
  await page.getByRole('link', { name: /返回上页/ }).click();
  await expect(origin).toBeFocused();
  await expect(page.getByText(/第 2 \/ /)).toBeVisible();
  await nav.getByRole('link', { name: '练习记录' }).click();
  await page.getByRole('combobox', { name: '类型', exact: true }).selectOption('drill');
  await page.getByRole('button', { name: '应用', exact: true }).click();
  await expect(page).toHaveURL(/kind=drill/);
  await expect(page.locator('tbody tr').first().locator('td').nth(2)).toHaveText('加练');
  await page.locator('tbody tr').first().getByRole('link').click();
  await expect(page.getByRole('heading', { name: '按键明细' })).toBeVisible();
  await nav.getByRole('link', { name: '家庭管理' }).click();
  await page.getByLabel('家庭搜索').fill(familyName);
  await page.getByRole('button', { name: '应用', exact: true }).click();
  await page.getByRole('link', { name: familyName, exact: true }).click();
  await page.getByRole('button', { name: '禁用家庭' }).click();
  await page.getByRole('button', { name: '确认禁用' }).click();
  await expect(page.getByText('已禁用', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '启用家庭' }).click();
  await page.getByRole('button', { name: '确认启用' }).click();
  await expect(page.getByText('已启用', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '重置密码' }).click();
  await expect(page.getByText('请先通过线下方式确认对方身份')).toBeVisible();
  await page.getByLabel('操作原因').fill('本地验收');
  // 延迟已被后端接收的真实响应，在请求中离开详情，再从通知返回。
  let received!: () => void;
  let deliver!: () => void;
  const committed = new Promise<void>((resolve) => (received = resolve));
  const release = new Promise<void>((resolve) => (deliver = resolve));
  await page.route('**/reset-password', async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    received();
    await release;
    await route.fulfill({ response });
  });
  await page.getByRole('button', { name: '确认重置' }).click();
  await committed;
  await nav.getByRole('link', { name: '操作日志' }).click();
  deliver();
  await expect(page.getByRole('status').filter({ hasText: '临时密码待领取' })).toBeVisible();
  await expect(page.locator('code')).toHaveCount(0);
  await page.getByRole('status').getByRole('link', { name: familyName }).click();
  await expect(page.getByText(/24 小时有效/)).toBeVisible();
  await page.getByRole('button', { name: '已记下，关闭' }).click();
  await expect(page.locator('code')).toHaveCount(0);
  // 失效请求不能自动重放。重登后保留理由，要求再次输入家庭名。
  await page.getByRole('button', { name: '删除家庭' }).click();
  await page.getByLabel('输入家庭名称').fill(familyName);
  await page.getByLabel('操作原因').fill('会话过期后需再次确认');
  await page.context().clearCookies();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByRole('alert')).toContainText('本次操作未执行');
  await page.getByLabel('管理员账号').fill('root');
  await page.getByLabel('密码', { exact: true }).fill('admin-e2e-changed');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByLabel('操作原因')).toHaveValue('会话过期后需再次确认');
  await expect(page.getByLabel('输入家庭名称')).toHaveValue('');
  // 从日志通知重新进入的详情没有查询上下文，回到搜索结果再删除。
  await nav.getByRole('link', { name: '家庭管理' }).click();
  await page.getByLabel('家庭搜索').fill(familyName);
  await page.getByRole('button', { name: '应用', exact: true }).click();
  await expect(page.locator('.list-summary')).toContainText('共 1 条');
  await page.getByRole('link', { name: familyName }).click();
  await page.getByRole('button', { name: '删除家庭' }).click();
  await page.getByLabel('输入家庭名称').fill(familyName);
  await page.getByLabel('操作原因').fill('删除本次验收样本');
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByText('已删除家庭「' + familyName + '」', { exact: false })).toBeVisible();
  await expect(page.getByText('暂无数据', { exact: true })).toBeVisible();
  await nav.getByRole('link', { name: '操作日志' }).click();
  await page.getByRole('combobox', { name: '操作类型', exact: true }).selectOption('family.delete');
  await page.getByRole('button', { name: '应用', exact: true }).click();
  await expect(page).toHaveURL(/action=family.delete/);
  await expect(page.locator('tbody tr').filter({ hasNotText: '删除家庭' })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: '删除本次验收样本' })).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
  await page.screenshot({ path: info.outputPath('audit-1024.png') });
  await nav.getByRole('link', { name: '账户设置' }).click();
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByRole('heading', { name: '管理员登录' })).toBeVisible();
});
