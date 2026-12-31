// 用独立家庭库检查结算读写、延迟备份和换档，不访问家庭接口。
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { activityContext } from '../activities/index';
import { canRecommendDraft, settleActivity, sortHarborDrafts } from '../activities/session-rules';
import { readStashedList } from '../engine/stash';
import { activity as notes } from '../activities/notes/logic';
import type { ActivityRun } from '../activities/types';
import { resolveActivityRestartMode, resolvePauseDialogState } from '../engine/restart';
import { shells } from '../activities/shells/logic';
import { LESSONS } from '../content/lessons';
import { makeBottle } from '../content/bottle';
import { newMail } from '../engine/postcard';
import { emptyProgress } from '../engine/progress';
import { Session } from '../engine/session';
import type { Posture } from '../engine/posture';
import { familyDbName, openDb, type SessionRec } from '../store/db';
import { Repo, type ExportData } from '../store/repo';
import { AppState } from './state.svelte';
import { resolveResultInvite } from './next-practice';

const family = { id: 'home', name: '家庭', account: 'test' };
const member = {
  id: 'child',
  avatar: 'cat',
  createdAt: 1,
  settings: { sound: false, voice: false, animations: true },
};
const lesson = LESSONS.find((l) => l.id === '1-3')!;
const posture: Posture = {
  v: 1,
  pairs: 40,
  altRatio: 1,
  distRatio: 1,
  rollover: 0,
  wordStartRatio: 1,
  shiftWrongSide: 0,
  flag: 'hunt',
  slowFinger: 'L:index',
};
const old: SessionRec = {
  profileId: member.id,
  startedAt: 1,
  kind: 'activity',
  refId: 'shells',
  complete: true,
  targetChars: 10,
  durationMs: 5000,
  firstTryCorrect: 10,
  extraErrors: 0,
  accuracy: 1,
  wpm: 24,
  cpm: 120,
  maxCombo: 10,
  perKey: {},
};
function summary() {
  const practice = new Session('fjdk slfj', { unit: 1 });
  [...practice.target].forEach((key, i) => practice.press(key, i * 400));
  return { ...practice.summary(4000), posture };
}

let app: AppState;
let repo: Repo;
function tabStorage() {
  const journal: Record<string, string> = {};
  return Object.assign(journal, {
    setItem(key: string, value: string) {
      journal[key] = value;
    },
    getItem(key: string) {
      return journal[key] ?? null;
    },
    removeItem(key: string) {
      delete journal[key];
    },
  });
}

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', { visibilityState: 'visible' });
  vi.stubGlobal('sessionStorage', tabStorage());
  app = new AppState();
  app.localRepo = new Repo(await openDb({}, 'local'));
  repo = new Repo(await openDb({}, familyDbName(family.id)));
  await repo.updateProfile(member);
  app.family = family;
  app.repo = repo;
  app.profile = member;
  app.profiles = [member];
  app.route = { name: 'lesson', lessonId: lesson.id };
  vi.spyOn(app, 'requestSync').mockImplementation(() => {});
  vi.spyOn(app, 'checkSession').mockResolvedValue();
});

afterEach(() => {
  app.repo?.db.close();
  app.localRepo?.db.close();
  repo.db.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function shellRound() {
  const ctx = activityContext({ '1-3': { ...emptyProgress(), firstPassedAt: 1 } });
  const params = ['f', 'j'];
  const task = shells.replay!.build(5, params, ctx)!;
  const run = {
    ...app.newRun(),
    id: shells.id,
    seed: 5,
    activityVer: shells.version,
    elapsedMs: 6_000,
    params,
    payload: task.targets.map((key, i) => [(i + 1) * 250, key]),
  };
  const submit = (saved: ActivityRun = run) =>
    settleActivity(
      shells,
      saved,
      ctx,
      (score) => app.finishActivity(shells, saved, score, 'activity:child:shells', ctx),
      (settled) => settled.result,
    );
  return { run, submit };
}

it.each([false, true])('同局交付冲突沿用先交的凭证，暂存槽 %s', async (stashed) => {
  const { run, submit } = shellRound();
  const key = 'activity:child:shells';
  const early = { ...run, payload: run.payload.slice(0, 3), elapsedMs: 1_000 };
  await repo.saveActivityDraft(key, early);
  vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('quota'));
  expect((await submit()).status).toBe('retry');
  const held = app.restoreActivityDraft(shells, early);
  await repo.saveActivityDraft(key, held);
  if (stashed)
    await repo.saveActivityDraft(key, {
      ...early,
      runId: 'other-run',
      startedAt: early.startedAt + 1,
    });
  const later = { ...early, elapsedMs: 30_000 };
  const other = new Repo(await openDb({}, familyDbName(family.id)));
  try {
    app.repo = other;
    expect(await submit(later)).toMatchObject({
      status: 'saved',
      result: { score: 200 },
      saved: { conflict: true },
    });
    expect(await submit()).toMatchObject({ status: 'saved', result: { score: 200 } });
    expect((await repo.listSessions(member.id)).map((row) => row.score)).toEqual([200]);
    expect(await repo.listOutbox()).toHaveLength(1);
    expect(await repo.listCoinRecords(member.id)).toHaveLength(1);
  } finally {
    app.repo = repo;
    other.db.close();
  }
});

it('启动恢复遇到同局较早草稿时保存较早的有效答案，不反复重试另一份答案', async () => {
  const { run, submit } = shellRound();
  const key = 'activity:child:shells';
  await repo.db.put('progress', {
    ...emptyProgress(),
    lessonId: '1-3',
    profileId: member.id,
    firstPassedAt: 1,
  });
  vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('quota'));
  vi.spyOn(repo, 'stagePractice').mockRejectedValueOnce(new Error('quota'));
  expect(
    await submit({ ...run, elapsedMs: 30_000, payload: run.payload.slice(0, 3) }),
  ).toMatchObject({
    status: 'retry',
  });
  await repo.saveActivityDraft(key, { ...run, retryEvidence: run.payload });
  await app.recoverResults();
  expect(app.recoveryPending).toBe(0);
  expect(await repo.listSessions(member.id)).toMatchObject([{ score: 200 }]);
  expect(await repo.listOutbox()).toHaveLength(1);
});

it.each(['1-3', '10-1'])('课程 %s 写失败立刻显示待保存且其他窗口可恢复', async (refId) => {
  const run = app.newRun();
  vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('quota'));
  await expect(app.save(run, 'lesson', refId, summary())).rejects.toThrow('quota');
  expect(app.recoveryPending).toBe(1);
  const other = new Repo(await openDb({}, familyDbName(family.id)));
  try {
    app.repo = other;
    vi.stubGlobal('sessionStorage', tabStorage());
    await app.recoverResults();
    await app.recoverResults();
    expect(app.recoveryPending).toBe(0);
    expect(await repo.listSessions(member.id)).toHaveLength(1);
    expect(await repo.listOutbox()).toHaveLength(1);
  } finally {
    app.repo = repo;
    other.db.close();
  }
});

it('两处持久存储同时失败时回地图保留唯一的内存凭证', async () => {
  vi.stubGlobal('sessionStorage', {
    setItem() {
      throw new Error('quota');
    },
    getItem() {
      throw new Error('blocked');
    },
    removeItem() {
      throw new Error('blocked');
    },
  });
  vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('quota'));
  vi.spyOn(repo, 'stagePractice').mockRejectedValueOnce(new Error('quota'));
  await expect(app.save(app.newRun(), 'lesson', lesson.id, summary())).rejects.toThrow('quota');
  app.route = { name: 'map' };
  expect(app.recoveryPending).toBe(1);
  expect(await repo.pendingPractice()).toEqual([]);
  await app.recoverResults();
  await app.recoverResults();
  expect(app.recoveryPending).toBe(0);
  expect(await repo.listSessions(member.id)).toHaveLength(1);
  expect(await repo.listOutbox()).toHaveLength(1);
});

it('邮局旧窗口的输入被单独保留，投递终态和奖励只写一次', async () => {
  const key = `postcard:${member.id}` as const;
  const original = newMail(makeBottle(1, 4), app.newRun(), []);
  expect(await repo.saveMailDraft(key, original, undefined, 'first')).toMatchObject({
    step: 'cover',
  });
  const first = (await repo.loadMailDraft(key))!;
  const other = new Repo(await openDb({}, familyDbName(family.id)));
  try {
    const stale = (await other.loadMailDraft(key))!;
    const sealed = { ...first, step: 'seal' as const };
    sealed.parts.english = { chars: 10, first: 10, extra: 0, ms: 5000, missed: '' };
    sealed.parts.pinyin = { ...sealed.parts.english };
    expect(await repo.saveMailDraft(key, sealed, first, 'first')).toMatchObject({ step: 'seal' });
    const newest = (await repo.loadMailDraft(key))!;
    await app.deliverMail(newest);
    await app.deliverMail(newest);
    stale.inputs!.english.push([Date.now(), 30, 'a']);
    expect(
      await other.saveMailDraft(key, { ...stale, step: 'english' }, stale, 'other'),
    ).toBeUndefined();
    expect((await other.mailConflicts(member.id))[0]?.inputs?.english.at(-1)?.[2]).toBe('a');
    expect(await other.loadMailDraft(key)).toMatchObject({ step: 'delivered' });
    expect(await other.listSessions(member.id)).toHaveLength(1);
    expect(await other.listOutbox()).toHaveLength(1);
  } finally {
    other.db.close();
  }
});

it('邮局回执仅留在标签页且邮袋已换版时保留旧输入并取消无效待办', async () => {
  const key = `postcard:${member.id}` as const;
  const original = newMail(makeBottle(1, 4), app.newRun(), []);
  original.step = 'seal';
  original.inputs!.english.push([Date.now(), 25, 'a']);
  const first = (await repo.saveMailDraft(key, original, undefined, 'first'))!;
  vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('quota'));
  vi.spyOn(repo, 'stagePractice').mockRejectedValueOnce(new Error('quota'));
  await expect(app.deliverMail(first)).rejects.toThrow('quota');
  expect(app.recoveryPending).toBe(1);
  const newDraft = newMail(makeBottle(2, 4), app.newRun(), []);
  expect(await repo.saveMailDraft(key, newDraft, first, 'second')).toBeDefined();
  await app.recoverResults();
  expect(app.recoveryPending).toBe(0);
  expect(await repo.listSessions(member.id)).toHaveLength(0);
  expect(await repo.loadMailDraft(key)).toMatchObject({ run: { runId: newDraft.run.runId } });
  expect((await repo.mailConflicts(member.id))[0]?.inputs?.english.at(-1)?.[2]).toBe('a');
});

it('交付失败回码头后同页和另一标签续玩都只能重试，旧草稿不能撤销交付或重复计分', async () => {
  const { run, submit } = shellRound();
  const key = 'activity:child:shells';
  const before = { ...run, payload: run.payload.slice(0, 3), elapsedMs: 1_000 };
  expect(app.restoreActivityDraft(shells, before).retryEvidence).toBeUndefined();
  await repo.saveActivityDraft(key, before);
  vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('quota'));
  expect((await submit()).status).toBe('retry');
  const retry = app.restoreActivityDraft(shells, before);
  expect(retry).toMatchObject({
    retryEvidence: run.payload,
    elapsedMs: run.elapsedMs,
    payload: run.payload,
  });
  await repo.saveActivityDraft(key, retry);
  const original = sessionStorage;
  vi.stubGlobal('sessionStorage', tabStorage());
  const other = new Repo(await openDb({}, familyDbName(family.id)));
  try {
    app.repo = other;
    const otherDraft = app.restoreActivityDraft(shells, (await other.getMeta(key))!);
    expect(otherDraft.retryEvidence).toEqual(run.payload);
    const waiting = otherDraft.retryEvidence !== undefined;
    expect(resolveActivityRestartMode(shells, waiting)).toBe('none');
    expect(
      resolvePauseDialogState({ error: '写盘失败', hasRetryEvidence: waiting, timeUp: false }),
    ).toMatchObject({ showRetry: true, showResume: false });
    await other.saveActivityDraft(key, { ...before, elapsedMs: 8_000 });
    await other.clearActivityDraft(key, run.runId);
    await expect(other.discardIncompleteAttempt(run.runId, key)).rejects.toThrow('已经交付');
    const swapped = await other.activateStashedDraft(key, 'activity-stash:child', 'shells', before);
    expect(swapped.draft).toEqual(otherDraft);
    expect(await other.listSessions(member.id)).toHaveLength(0);
    expect((await submit(otherDraft)).status).toBe('saved');
    expect(await other.getMeta(key)).toBeUndefined();
  } finally {
    app.repo = repo;
    other.db.close();
    vi.stubGlobal('sessionStorage', original);
  }
  await app.recoverResults();
  expect(await repo.listSessions(member.id)).toHaveLength(1);
  const queued = (await repo.listOutbox()).filter((r) => r.clientId === run.runId);
  expect(queued).toHaveLength(1);
  expect(JSON.stringify(queued)).not.toContain('retryEvidence');
});

it.each([true, false])(
  '不同窗口同参数开了两局，较新草稿与较早待结算局都能找回，先交付 %s',
  async (first) => {
    const { run, submit } = shellRound();
    const waiting = { ...run, retryEvidence: run.payload };
    const newer = {
      ...run,
      runId: 'newer',
      startedAt: run.startedAt + 1,
      lastActionAt: run.startedAt + 5,
    };
    const key = 'activity:child:shells';
    const stashKey = 'activity-stash:child';
    const other = new Repo(await openDb({}, familyDbName(family.id)));
    try {
      if (first) await repo.saveActivityDraft(key, waiting);
      await other.saveActivityDraft(key, newer);
      if (!first) await repo.saveActivityDraft(key, waiting);
      await repo.saveActivityDraft(key, run);
      expect(await other.getMeta(key)).toEqual(newer);
      const stored = readStashedList(await other.getMeta(stashKey), 'shells');
      expect(stored).toEqual([waiting]);
      expect(sortHarborDrafts([newer, ...stored], run.profileId)[0]).toEqual(waiting);
      await expect(other.discardIncompleteAttempt(run.runId, key)).rejects.toThrow('已经交付');
      if (first) {
        const restored = await other.activateStashedDraft(key, stashKey, 'shells', run);
        expect(restored.draft).toEqual(waiting);
        expect(restored.stashedList).toEqual([newer]);
      }
      expect((await submit(waiting)).status).toBe('saved');
      const remaining = [
        await other.getMeta(key),
        ...readStashedList(await other.getMeta(stashKey), 'shells'),
      ].filter(Boolean);
      expect(remaining).toEqual([newer]);
      expect(await other.listSessions(member.id)).toHaveLength(1);
    } finally {
      other.db.close();
    }
  },
);

it('创作保留编辑内容和提交的作品凭证，普通未交付局及其他家庭成员的回执不参与恢复', async () => {
  const run = {
    ...app.newRun(),
    id: notes.id,
    seed: 1,
    params: null,
    activityVer: notes.version,
    elapsedMs: 9_000,
    payload: { mode: 'reply', text: '收到' },
  };
  const key = 'activity:child:notes';
  vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('quota'));
  await expect(
    app.finishActivity(
      notes,
      { ...run, payload: 'source-note' },
      { score: 0, chars: 2, passed: true },
      key,
    ),
  ).rejects.toThrow('quota');
  const restored = app.restoreActivityDraft(notes, run);
  expect(restored.payload).toEqual(run.payload);
  expect(restored.retryEvidence).toBe('source-note');
  expect(canRecommendDraft({ ...restored, payload: null })).toBe(true);
  expect(
    app.restoreActivityDraft(notes, { ...run, runId: 'unfinished' }).retryEvidence,
  ).toBeUndefined();
  expect(app.restoreActivityDraft(shells, run).retryEvidence).toBeUndefined();
  app.profile = { ...member, id: 'sibling' };
  expect(
    app.restoreActivityDraft(notes, { ...run, profileId: 'sibling' }).retryEvidence,
  ).toBeUndefined();
  app.profile = member;
  app.family = { ...family, id: 'other' };
  expect(app.restoreActivityDraft(notes, run).retryEvidence).toBeUndefined();
});

it('活动写盘失败或提交后丢失回执，沿用同一局重试只产生一条成绩和一笔奖励', async () => {
  const { run, submit } = shellRound();
  const commit = repo.commitPractice.bind(repo);
  vi.spyOn(repo, 'commitPractice')
    .mockRejectedValueOnce(new Error('quota'))
    .mockImplementationOnce(async (write) => {
      await commit(write);
      throw new Error('lost receipt');
    });
  expect((await submit()).status).toBe('retry');
  expect(await repo.listSessions(member.id)).toHaveLength(0);
  expect((await submit()).status).toBe('retry');
  expect(await submit()).toMatchObject({
    status: 'saved',
    result: { score: 200 },
    saved: { freshBadgeIds: [] },
  });
  expect(await repo.listSessions(member.id)).toHaveLength(1);
  expect((await repo.listOutbox()).filter((r) => r.clientId === run.runId)).toHaveLength(1);
  expect(
    (await repo.listCoinRecords(member.id)).filter((r) => r.clientId === run.runId),
  ).toHaveLength(1);
});

it('另一窗口先收集贝壳时，本局只报告实际新增的收藏，金币查询早于备份', async () => {
  const { submit } = shellRound();
  const second = new Repo(await openDb({}, familyDbName(family.id)));
  await second.awardBadges(member.id, ['shell:f']);
  second.db.close();
  expect(app.profile?.badges).toBeUndefined();
  const coins = vi.spyOn(repo, 'listCoinRecords');
  const snapshot = vi.spyOn(repo, 'snapshot');
  expect(await submit()).toMatchObject({
    status: 'saved',
    saved: { coins: 10, badgeIds: ['shell:f', 'shell:j'], freshBadgeIds: ['shell:j'] },
  });
  expect(coins).toHaveBeenCalledBefore(snapshot);
  expect(await submit()).toMatchObject({ status: 'saved', saved: { freshBadgeIds: [] } });
});

it('活动提交期间换家庭，新家庭同 ID 成员不会被记为已完成差事', async () => {
  const { submit } = shellRound();
  const other = new Repo(await openDb({}, familyDbName('other')));
  await other.updateProfile(member);
  const commit = repo.commitPractice.bind(repo);
  vi.spyOn(repo, 'commitPractice').mockImplementationOnce(async (write) => {
    const saved = await commit(write);
    app.family = { ...family, id: 'other' };
    app.repo = other;
    return saved;
  });
  expect((await submit()).status).toBe('saved');
  expect((await other.listProfiles())[0]?.errands).toBeUndefined();
  expect(await other.getMeta('snapshotPending')).toBeUndefined();
  expect(await repo.getMeta('snapshotPending')).toBe(true);
});

it('一次成员历史同时用于勋章、姿势和里程碑，慢备份不阻塞本局成绩', async () => {
  await repo.saveResult(member.id, { session: old });
  // 中间有多局无法判断姿势，继续回溯满三次有效结论，但按键加练仍只看最近五局。
  for (let i = 2; i <= 9; i++)
    await repo.saveResult(member.id, {
      session: {
        ...old,
        kind: 'drill',
        refId: 'daily',
        startedAt: i,
        posture: i < 4 ? posture : undefined,
      },
    });
  const read = vi.spyOn(repo, 'settlementSessions');
  let finish!: () => void;
  const wait = new Promise<void>((done) => (finish = done));
  const backup = repo.snapshot.bind(repo);
  vi.spyOn(repo, 'snapshot').mockImplementationOnce(async () => {
    await wait;
    await backup(true);
  });
  const run = app.newRun();
  const result = await app.finishLesson(lesson, summary(), run);
  expect(read).toHaveBeenCalledExactlyOnceWith(member.id, {});
  expect(result.postureTip).toBe('hunt');
  expect(result.fingerDrill).toBeUndefined();
  expect(result.badges?.map((b) => b.id)).toContain('first-lesson');
  expect(result.inviteHistory).toEqual({
    familyId: family.id,
    profileId: member.id,
    dataRev: app.dataRev,
    played: ['shells'],
  });
  const input = { result, ctx: app.activityContext, profile: {}, stats: {} };
  expect(resolveResultInvite({ ...input, playedActivityIds: [] })?.activityId).toBe('shells');
  expect(
    resolveResultInvite({ ...input, playedActivityIds: result.inviteHistory!.played }),
  ).toBeUndefined();
  expect(await repo.getMeta('snapshotPending')).toBe(true);
  expect(await repo.getMeta('snapshots')).toBeUndefined();
  expect(await repo.runSyncStatus(run.runId)).toBe('pending');
  finish();
  await expect(result.backup).resolves.toBe(true);
  expect(await repo.getMeta('snapshotPending')).toBeUndefined();
  const data: ExportData = JSON.parse((await repo.getMeta('snapshots'))![0]!.json);
  expect(data.sessions.at(-1)?.clientId).toBe(run.runId);
  expect(data.profiles[0]?.badges?.['first-lesson']).toBeDefined();
});

it('备份失败时给出本局回执，断开重开仍保留成绩、队列和进度，只补做一次快照', async () => {
  vi.spyOn(repo, 'snapshot').mockRejectedValueOnce(new Error('quota'));
  const run = app.newRun();
  const result = await app.finishLesson(lesson, summary(), run);
  await expect(result.backup).resolves.toBe(false);
  expect(await repo.getMeta('snapshotPending')).toBe(true);
  expect((await repo.getProgress(member.id))[lesson.id]?.attempts).toBe(1);
  await app.enterFamily(family);
  const reopened = app.repo!;
  expect(await reopened.getMeta('snapshotPending')).toBeUndefined();
  expect(await reopened.runSyncStatus(run.runId)).toBe('pending');
  expect(await reopened.listSessions(member.id)).toHaveLength(1);
  expect((await reopened.getProgress(member.id))[lesson.id]?.attempts).toBe(1);
  expect(await reopened.getMeta('snapshots')).toHaveLength(1);
  await app.enterFamily(family);
  expect(await app.repo!.getMeta('snapshots')).toHaveLength(1);
});

it.each([
  [false, false],
  [true, false],
  [false, true],
])(
  '授章前中断，选人后最新快照包含补发勋章（手动选人 %s，重放待保存记录 %s）',
  async (manual, replay) => {
    await repo.setMeta('lastMemberId', member.id);
    await repo.setMeta('chooseMemberOnStart', manual);
    await repo.updateProfile({ ...member, id: 'sibling', createdAt: 2 });
    const run = app.newRun();
    const score = summary();
    if (replay) {
      app.ready = true;
      vi.spyOn(repo, 'commitPractice').mockRejectedValueOnce(new Error('interrupted'));
    }
    const save = app.save(run, 'lesson', lesson.id, score, {
      ref: { id: lesson.id, unit: lesson.unit, kind: lesson.kind },
      attempt: { stars: 3, accuracy: score.accuracy, wpm: score.wpm },
    });
    if (replay) {
      await expect(save).rejects.toThrow('interrupted');
      expect(await repo.listSessions(member.id)).toEqual([]);
    } else {
      await save;
      expect(await repo.getMeta('snapshotPending')).toBe(true);
    }
    expect(await repo.getMeta('snapshots')).toBeUndefined();
    expect(app.profile?.badges).toBeUndefined();
    await app.enterFamily(family);
    if (manual) {
      expect(app.profile).toBeNull();
      await app.selectProfile(app.profiles.find((p) => p.id === member.id)!);
    }
    expect(app.profile?.id).toBe(member.id);
    expect(app.profile?.badges).toMatchObject({
      'first-lesson': expect.any(Number),
      'first-3star': expect.any(Number),
      'wpm-20': expect.any(Number),
    });
    const reopened = app.repo!;
    expect(await reopened.getMeta('snapshotPending')).toBeUndefined();
    const snapshots = (await reopened.getMeta('snapshots'))!;
    if (!manual) expect(snapshots).toHaveLength(1);
    const data: ExportData = JSON.parse(snapshots[0]!.json);
    expect(data.profiles.find((p) => p.id === member.id)?.badges).toEqual(app.profile?.badges);
    expect(data.profiles.find((p) => p.id === 'sibling')?.badges).toBeUndefined();
    expect(data.sessions).toMatchObject([{ clientId: run.runId }]);
    expect(await reopened.runSyncStatus(run.runId)).toBe('pending');
    await app.selectProfile(app.profile!);
    expect(await reopened.getMeta('snapshots')).toHaveLength(snapshots.length);
  },
);

it('加练时授章失败仍可显示提示，备份与成绩照常完成', async () => {
  const drill = { name: 'drill' as const, text: 'fjdk slfj', weak: [] };
  app.route = drill;
  vi.spyOn(app, 'checkBadges').mockRejectedValueOnce(new Error('badges'));
  const result = await app.finishDrill(drill, summary(), app.newRun());
  expect(result.saveNotice).toContain('勋章将在下次进入档案时更新');
  await expect(result.backup).resolves.toBe(true);
  expect(await repo.listSessions(member.id)).toMatchObject([{ kind: 'drill', complete: true }]);
});

it('历史读取期间更换家庭，同 ID 新成员不会收到旧局的奖励、备份或邀请', async () => {
  const other = new Repo(await openDb({}, familyDbName('other')));
  await other.updateProfile(member);
  const read = repo.settlementSessions.bind(repo);
  vi.spyOn(repo, 'settlementSessions').mockImplementationOnce(async (id, badges) => {
    const rows = await read(id, badges);
    app.family = { ...family, id: 'other' };
    app.repo = other;
    return rows;
  });
  const result = await app.finishLesson(lesson, summary(), app.newRun());
  expect(result.inviteHistory).toBeUndefined();
  expect(result.badges).toEqual([]);
  expect(await other.getMeta('snapshots')).toBeUndefined();
  expect(await other.listSessions(member.id)).toEqual([]);
  expect((await other.listProfiles())[0]?.badges).toBeUndefined();
  expect(await repo.getMeta('snapshotPending')).toBe(true);
});
