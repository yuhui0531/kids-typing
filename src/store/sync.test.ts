import { describe, expect, it } from 'vitest';
import type { Profile, ProgressRec, SessionRec } from './db';
import { formatCode, merge, newCode, normalizeCode, sameData, type SyncDoc } from './sync';

const profile = (id: string, extra: Partial<Profile> = {}): Profile => ({
  id,
  avatar: 'bear',
  createdAt: 1,
  settings: { sound: true, voice: false, animations: true },
  ...extra,
});
const prog = (profileId: string, lessonId: string, p: Partial<ProgressRec> = {}): ProgressRec => ({
  profileId,
  lessonId,
  stars: 0,
  bestAccuracy: 0,
  bestWpm: 0,
  attempts: 1,
  failStreak: 1,
  provisional: false,
  ...p,
});
const sess = (id: number, startedAt: number, extra: Partial<SessionRec> = {}): SessionRec => ({
  id,
  profileId: 'p1',
  kind: 'lesson',
  refId: '1-1',
  startedAt,
  durationMs: 60000,
  complete: true,
  targetChars: 10,
  firstTryCorrect: 10,
  extraErrors: 0,
  accuracy: 1,
  cpm: 10,
  wpm: 2,
  maxCombo: 10,
  perKey: {},
  ...extra,
});
const doc = (d: Partial<SyncDoc>): SyncDoc => ({
  app: 'kids-typing',
  version: 1,
  exportedAt: 0,
  profiles: [],
  progress: [],
  sessions: [],
  keyStats: [],
  ...d,
});

describe('sync merge', () => {
  it('星星取高的，通关时间取早的，练习记录取并集且本机 id 不变', () => {
    const local = doc({
      profiles: [profile('p1')],
      progress: [prog('p1', '1-1', { stars: 2, firstPassedAt: 200, attempts: 3 })],
      sessions: [sess(1, 100), sess(2, 300)],
    });
    const remote = doc({
      profiles: [profile('p1')],
      progress: [prog('p1', '1-1', { stars: 3, firstPassedAt: 150, attempts: 2 })],
      sessions: [sess(1, 100), sess(2, 500)],
    });
    const m = merge(local, remote);
    expect(m.progress[0]).toMatchObject({
      stars: 3,
      firstPassedAt: 150,
      attempts: 3,
      failStreak: 0,
    });
    expect(m.sessions.map((s) => [s.id, s.startedAt])).toEqual([
      [1, 100],
      [2, 300],
      [3, 500],
    ]);
  });

  it('游戏成绩取高的，勋章取最早得到的；两边各自的档案都留下', () => {
    const local = doc({
      profiles: [profile('p1', { games: { letters: { level: 3, score: 25 } }, badges: { a: 50 } })],
    });
    const remote = doc({
      profiles: [
        profile('p1', { games: { letters: { level: 5, score: 41 } }, badges: { a: 10, b: 20 } }),
        profile('p2'),
      ],
    });
    const m = merge(local, remote);
    expect(m.profiles.find((p) => p.id === 'p1')).toMatchObject({
      games: { letters: { level: 5, score: 41 } },
      badges: { a: 10, b: 20 },
    });
    expect(m.profiles.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
  });

  it('删掉的档案不会被另一台设备复活', () => {
    const local = doc({ profiles: [profile('p1')], deleted: ['p2'] });
    const remote = doc({
      profiles: [profile('p1'), profile('p2')],
      progress: [prog('p2', '1-1')],
      sessions: [sess(9, 1, { profileId: 'p2' })],
    });
    const m = merge(local, remote);
    expect(m.profiles.map((p) => p.id)).toEqual(['p1']);
    expect(m.progress).toEqual([]);
    expect(m.sessions).toEqual([]);
    expect(m.deleted).toEqual(['p2']);
  });

  it('合并后再合并不再变化（不会来回上传）', () => {
    const a = doc({ profiles: [profile('p1')], sessions: [sess(1, 100)] });
    const b = doc({ profiles: [profile('p1')], sessions: [sess(7, 100), sess(8, 200)] });
    const m = merge(a, b);
    expect(sameData(merge(m, m), m)).toBe(true);
    // 对方拿到 m 后合并：只是会话 id 不同，也算一样
    expect(sameData(merge(b, m), m)).toBe(true);
    expect(sameData(a, b)).toBe(false);
  });

  it('同步码：24 位、去掉易混字符；抄写时的空格横线小写都能认', () => {
    const c = newCode();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{24}$/);
    expect(normalizeCode(formatCode(c).toLowerCase())).toBe(c);
    expect(normalizeCode('ABC')).toBeNull();
    expect(normalizeCode('O'.repeat(24))).toBeNull();
  });
});
