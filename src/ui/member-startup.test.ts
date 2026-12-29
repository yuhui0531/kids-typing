// 在隔离的家庭库验证开机选人偏好，确保离线、同名和待传记录不受影响。by AI.Coding
import 'fake-indexeddb/auto';
import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import { familyDbName, openDb } from '../store/db';
import { Repo } from '../store/repo';
import { featuredAvatarIds } from './art';
import MemberMenu from './components/MemberMenu.svelte';
import Profiles from './pages/Profiles.svelte';
import { app, AppState } from './state.svelte';

it('同名编号独立显示，选人卡和地图保留十字昵称的最后一个字', () => {
  const same = '小星星爱吃巧克力蛋糕';
  const other = '小星星爱吃巧克力蛋卷';
  app.family = { id: 'names', name: '测试家庭', account: 'test' };
  app.profiles = [same, other, same].map((name, i) => ({
    id: String(i),
    name,
    avatar: ['bear', 'cat', 'fox'][i]!,
    createdAt: i,
    settings: { sound: false, voice: false, animations: true },
  }));
  try {
    const cards = render(Profiles).body;
    expect(cards.match(/class="member-number\b/g)).toHaveLength(2);
    for (const [index, label] of [same + ' · 1', other, same + ' · 3'].entries()) {
      expect(cards).toContain(`aria-label="${label}"`);
      const trigger = render(MemberMenu, {
        props: { profile: app.profiles[index]!, prominent: true },
      }).body;
      expect(trigger).toContain(`aria-label="${label}"`);
      expect(trigger).toContain(`>${label}</span>`);
    }
  } finally {
    app.family = null;
    app.profiles = [];
  }
});

it.each([
  [true, 2, 'profiles'],
  [false, 2, 'map'],
  [undefined, 2, 'map'],
  [true, 1, 'map'],
] as const)('本机先选人 %s、家庭 %i 人，应进入 %s', async (choose, count, expected) => {
  const family = { id: `startup-${choose}-${count}`, name: '测试家庭', account: 'test' };
  const state = new AppState();
  const profile = {
    id: 'last',
    name: '同名',
    avatar: 'bear',
    createdAt: 1,
    settings: { sound: true, voice: false, animations: true },
  };
  const repo = new Repo(await openDb({}, familyDbName(family.id)));
  state.localRepo = new Repo(await openDb({}, 'startup-local-' + family.id));
  // 使用真实的档案读写和路由，测试中不访问服务器，也不建立跨窗口通道。
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.spyOn(state, 'checkSession').mockResolvedValue(undefined);
  try {
    await repo.updateProfile(profile);
    if (count === 2)
      await repo.updateProfile({ ...profile, id: 'other', avatar: 'fox', createdAt: 2 });
    await repo.patchSettings(profile.id, { sound: false });
    await repo.setMeta('lastMemberId', profile.id);
    if (choose !== undefined) await repo.setMeta('chooseMemberOnStart', choose);
    await state.enterFamily(family);
    expect(state.route.name).toBe(expected);
    expect(state.profile?.id).toBe(expected === 'map' ? 'last' : undefined);
    if (expected === 'profiles') {
      await state.selectProfile(state.profiles.find((member) => member.id === 'other')!);
      expect(state.profile?.id).toBe('other');
      expect(state.profile?.settings.sound).toBe(true);
      expect(await repo.getMeta('lastMemberId')).toBe('other');
    }
    expect((await repo.listDirtyMembers()).map((member) => member.profile.id)).toContain('last');
  } finally {
    vi.unstubAllGlobals();
    state.repo?.db.close();
    state.localRepo.db.close();
    repo.db.close();
  }
});

it('常用头像已被三位家人选完时，首屏仍能直接选新头像', () => {
  const defaults = featuredAvatarIds('');
  const taken = new Set(defaults);
  const alternatives = featuredAvatarIds('', taken);
  expect(alternatives.length).toBeGreaterThan(0);
  expect(alternatives.every((id) => !taken.has(id))).toBe(true);
  expect(featuredAvatarIds(alternatives[0]!, taken)).toContain(alternatives[0]);
  expect(featuredAvatarIds('', new Set(defaults.slice(0, 2)))).toEqual(defaults);
});
