// 家庭上传限额与独立本机库在断线后的收敛回归。by AI.Coding
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { openDb } from './db';
import { pullFamily, pushOutbox } from './family';
import { prepareMemberArchive } from './member-archive';
import type { PullResult } from './pull-protocol';
import { Repo } from './repo';

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 31);
type Uploaded = NonNullable<PullResult['records']>[number] & {
  memberId: string;
  clientId: string;
  ver: number;
};

/** 最小可上传记录，按成员内发生时序生成。 */
function rec(memberId: string, seq: number): Uploaded {
  return {
    memberId,
    clientId: `${memberId}-${String(seq).padStart(3, '0')}`,
    ver: 1,
    kind: 'lesson',
    refId: '1-1',
    startedAt: NOW - 1000 + seq,
    complete: true,
    targetChars: 10,
    durationMs: 10000,
    accuracy: 1,
    firstTryCorrect: 10,
    extraErrors: 0,
    cpm: 60,
    wpm: 12,
    maxCombo: 10,
  };
}

/** 使用正常待传表，按逆序放入测试记录以覆盖客户端排序。 */
async function queue(repo: Repo, rows: readonly Uploaded[]) {
  const tx = repo.db.transaction('outbox', 'readwrite');
  await Promise.all(
    rows.map((row) =>
      tx.store.put({
        memberId: row.memberId,
        clientId: row.clientId,
        ver: row.ver,
        rec: { ...row },
      }),
    ),
  );
  await tx.done;
}

/** 在模拟 API 中重现成员独立的滑动窗口，成员之间不借用额度。 */
function practiceQuota(now: () => number) {
  const cloud = new Map<string, { at: number; row: Uploaded }>();
  const calls: { memberId: string; records: Uploaded[]; blocked: boolean }[] = [];
  const fetcher = vi.fn(async (_path: string, request: RequestInit) => {
    const { records } = JSON.parse(String(request.body)) as { records: Uploaded[] };
    const memberId = records[0]!.memberId;
    expect(records.length).toBeLessThanOrEqual(20);
    expect(records.every((row) => row.memberId === memberId)).toBe(true);
    const recent = [...cloud.values()]
      .filter((entry) => entry.row.memberId === memberId && entry.at > now() - HOUR)
      .sort((a, b) => a.at - b.at);
    const needed = recent.length + records.filter((row) => !cloud.has(row.clientId)).length - 60;
    calls.push({ memberId, records, blocked: needed > 0 });
    if (needed > 0) {
      return Response.json(
        {
          error: 'too many records',
          retryAfterMs: recent[needed - 1]!.at + HOUR - now(),
        },
        { status: 429 },
      );
    }
    for (const row of records) {
      if (!cloud.has(row.clientId)) cloud.set(row.clientId, { at: now(), row });
    }
    return Response.json({
      accepted: records.map(({ clientId, ver }) => ({ clientId, ver })),
      dropped: [],
      gone: [],
    });
  });
  return { calls, cloud, fetcher };
}

const quotaCases = [59, 60, 61, 120].flatMap((a) => [1, 20].map((b) => [a, b] as const));

it.each(quotaCases)('A 积压 %i、B 积压 %i 时逐轮公平上传，重开仍按服务时限补完', async (a, b) => {
  let time = NOW;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => time);
  const name = `fair-quota-${a}-${b}`;
  const quota = practiceQuota(() => time);
  let repo = new Repo(await openDb({}, name));
  vi.stubGlobal('fetch', quota.fetcher);
  const originals = [
    ...Array.from({ length: a }, (_, i) => rec('learner-a', i)),
    ...Array.from({ length: b }, (_, i) => rec('learner-b', i + 200)),
  ];
  try {
    await queue(repo, [...originals].reverse());
    const initial = await pushOutbox(repo);
    expect(quota.calls.slice(0, 2).map((call) => call.memberId)).toEqual([
      'learner-a',
      'learner-b',
    ]);
    expect(
      [...quota.cloud.values()].filter(({ row }) => row.memberId === 'learner-b'),
    ).toHaveLength(b);
    expect((await repo.listOutbox()).length).toBe(Math.max(0, a - 60));
    if (a > 60) {
      expect(initial.retryAt).toBe(NOW + HOUR);
      expect(quota.calls.filter(({ blocked }) => blocked)).toHaveLength(1);
      const requested = quota.calls.length;
      repo.db.close();
      repo = new Repo(await openDb({}, name));
      time = NOW + HOUR - 1;
      expect((await pushOutbox(repo)).retryAt).toBe(NOW + HOUR);
      expect(quota.calls).toHaveLength(requested);
      const newcomer = rec('learner-b', 999);
      await queue(repo, [newcomer]);
      await pushOutbox(repo);
      expect(quota.calls).toHaveLength(requested + 1);
      expect(quota.cloud.has(newcomer.clientId)).toBe(true);
      time = NOW + HOUR;
      expect((await pushOutbox(repo)).retryAt).toBeUndefined();
    } else {
      expect(initial.retryAt).toBeUndefined();
    }
    expect(await repo.countOutbox()).toBe(0);
    expect([...quota.cloud.values()].map(({ row }) => row.clientId)).toEqual(
      expect.arrayContaining(originals.map((row) => row.clientId)),
    );
    const acceptedA = quota.calls
      .filter(({ memberId, blocked }) => memberId === 'learner-a' && !blocked)
      .flatMap(({ records }) => records.map((row) => row.clientId));
    expect(acceptedA).toEqual(originals.slice(0, a).map((row) => row.clientId));
  } finally {
    repo.db.close();
    vi.unstubAllGlobals();
    clock.mockRestore();
  }
});

it('各自使用本机库时上传回执丢失，另一设备能读取已写记录，原设备重放不会新增成绩', async () => {
  const author = new Repo(await openDb({}, 'lost-ack-device-a'));
  const reader = new Repo(await openDb({}, 'lost-ack-device-b'));
  const original = rec('same-child', 1);
  const cloud = new Map<string, Uploaded>();
  let commits = 0;
  let loseAck = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, req: RequestInit) => {
      if (path.startsWith('/api/pull?')) {
        const since = Number(new URL(path, 'http://test.local').searchParams.get('since'));
        return Response.json({
          cursor: 100,
          members: [],
          progress: [],
          keyStats: [],
          deleted: [],
          records: since < 100 ? [...cloud.values()] : [],
          page: { from: null, next: null, head: 100 },
        });
      }
      const { records } = JSON.parse(String(req.body)) as { records: Uploaded[] };
      for (const row of records) {
        if (!cloud.has(row.clientId)) {
          commits++;
          cloud.set(row.clientId, row);
        }
      }
      if (loseAck) {
        loseAck = false;
        throw new TypeError('response lost after commit');
      }
      return Response.json({
        accepted: [{ clientId: original.clientId, ver: 1 }],
        dropped: [],
        gone: [],
      });
    }),
  );
  try {
    await queue(author, [original]);
    await expect(pushOutbox(author)).rejects.toThrow('response lost after commit');
    expect(await author.countOutbox()).toBe(1);
    await pullFamily(reader);
    expect(await reader.listSessions(original.memberId)).toMatchObject([
      { clientId: original.clientId },
    ]);
    await pushOutbox(author);
    await pullFamily(reader);
    expect(commits).toBe(1);
    expect(await author.countOutbox()).toBe(0);
    expect(await reader.listSessions(original.memberId)).toHaveLength(1);
  } finally {
    author.db.close();
    reader.db.close();
    vi.unstubAllGlobals();
  }
});

it.each([
  '删除本局路书',
  '已归本机草稿的回执后来失去原路书',
  '服务端已保存的局后来清理作品',
  '原件永久拒绝后回执入草稿',
] as const)('%s时以云端回执结束依赖成绩，放行同成员的装扮和归档', async (scenario) => {
  const repo = new Repo(await openDb({}, scenario));
  const familyId = 'route-book-house';
  const memberId = 'reader';
  const original = {
    id: memberId,
    avatar: 'bear',
    createdAt: 1,
    settings: { sound: true, voice: false, animations: true },
    badges: { 'own:straw-hat': 1 },
  };
  await repo.updateProfile(original);
  const sourceRejected = scenario === '原件永久拒绝后回执入草稿';
  const hasReceipt = sourceRejected || scenario === '已归本机草稿的回执后来失去原路书';
  const accepted = scenario === '服务端已保存的局后来清理作品';
  const source = await repo.saveFamilyItem({
    id: 'route',
    familyId,
    memberId: hasReceipt ? 'author' : memberId,
    type: 'routebook',
    json: { title: '原创海图', rev: 1 },
    deleted: false,
  });
  const work = hasReceipt
    ? await repo.saveFamilyItem({
        id: 'reply',
        familyId,
        memberId,
        type: 'routebook-receipt',
        json: { routeItemId: source.id, routeRev: 1, authorId: source.memberId, note: '原始留言' },
        deleted: false,
      })
    : source;
  if (sourceRejected) {
    await repo.ackFamilyItems([
      { id: source.id, ver: source.ver, reason: 'bad family item content' },
    ]);
  } else if (hasReceipt) {
    await repo.ackFamilyItems([
      { id: work.id, ver: work.ver, reason: 'family item source rejected' },
    ]);
  }
  const grade = {
    ...rec(memberId, 1),
    clientId: work.id,
    refId: 'route-book',
    kind: 'activity' as const,
    activityPassed: true,
    score: 0,
  };
  await repo.saveResult(memberId, {
    session: { ...grade, profileId: memberId, perKey: {} },
    outbox: {
      memberId,
      clientId: grade.clientId,
      ver: grade.ver,
      rec: { ...grade, payload: work.id },
    },
  });
  if (!sourceRejected)
    await repo.saveFamilyItem({ ...source, deleted: true, json: null }, true, source.ver);
  const newProfile = await repo.patchSettings(memberId, { wear: { head: 'straw-hat' } });
  const sent: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, req: RequestInit) => {
      if (path === `/api/members/${memberId}/archive?deletion=1`) {
        return Response.json({
          revision: 'verified-backup',
          data: {
            familyId,
            profile: newProfile,
            sessions: accepted ? [grade] : [],
            progress: [],
            keyStats: [],
            familyItems: [],
          },
        });
      }
      const body = JSON.parse(String(req.body));
      if (body.familyItems) {
        sent.push('remove');
        expect(body.familyItems).toMatchObject([{ id: source.id, deleted: true }]);
        return Response.json({
          familyItems: [{ id: source.id, ver: source.ver + 1, item: body.familyItems[0] }],
        });
      }
      if (body.records) {
        sent.push('record');
        expect(body.records).toMatchObject([{ clientId: work.id, ver: grade.ver }]);
        return Response.json({
          accepted: accepted ? [{ memberId, clientId: work.id, ver: grade.ver }] : [],
          dropped: accepted
            ? []
            : [{ memberId, clientId: work.id, reason: 'bad activity evidence' }],
          gone: [],
        });
      }
      sent.push('wear');
      expect(body.members).toMatchObject([{ id: memberId, wear: { head: 'straw-hat' } }]);
      return Response.json({ gone: [], members: [newProfile] });
    }),
  );
  try {
    await pushOutbox(repo);
    expect(sent).toEqual(sourceRejected ? ['record', 'wear'] : ['remove', 'record', 'wear']);
    expect(await repo.countOutbox()).toBe(0);
    expect(await repo.listDirtyMembers()).toEqual([]);
    const [saved] = await repo.listSessions(memberId);
    expect(saved).toMatchObject({ clientId: work.id, ver: grade.ver, score: grade.score });
    expect(saved?.syncRejection).toBe(
      accepted
        ? undefined
        : sourceRejected
          ? 'route book item rejected'
          : 'route book item removed',
    );
    if (hasReceipt)
      expect(await repo.listRejectedFamilyItems(memberId)).toMatchObject([
        { item: { json: { note: '原始留言' } } },
      ]);
    const archive = await prepareMemberArchive(repo, familyId, memberId);
    const exported = JSON.parse(await archive.file.text());
    expect(exported.local.localOnly).toHaveLength(accepted ? 0 : 1);
    if (hasReceipt)
      expect(exported.local.drafts[`family-item-rejections:${memberId}`]).toMatchObject([
        { item: { json: { note: '原始留言' } } },
      ]);
    expect(archive.sessions).toBe(1);
  } finally {
    vi.unstubAllGlobals();
    repo.db.close();
  }
});

const routeBookSourceCases = ['原件后续下载', '原作者由另一端删除'] as const;

it.each(routeBookSourceCases)('路书回执缺少原件后处理原成绩（%s）', async (scenario) => {
  const repo = new Repo(await openDb({}, `missing-route-book-${scenario}`));
  const authorRemoved = scenario === '原作者由另一端删除';
  const familyId = 'route-book-house';
  const memberId = 'reader';
  const replyNote = { mode: 'reply', to: 'author', replyTo: 'original-note', text: '保留纸条原文' };
  const receipt = await repo.saveFamilyItem({
    id: 'reply',
    familyId,
    memberId,
    type: 'routebook-receipt',
    json: { routeItemId: 'route', routeRev: 1, authorId: 'author' },
    deleted: false,
  });
  const grade = {
    ...rec(memberId, 1),
    clientId: receipt.id,
    refId: 'route-book',
    kind: 'activity' as const,
    activityPassed: true,
    score: 0,
  };
  await repo.saveResult(memberId, {
    session: { ...grade, profileId: memberId, perKey: {} },
    outbox: {
      memberId,
      clientId: grade.clientId,
      ver: grade.ver,
      rec: { ...grade, payload: receipt.id },
    },
  });
  const sent: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, req: RequestInit) => {
      const body = JSON.parse(String(req.body));
      if (body.familyItems) {
        sent.push('receipt');
        expect(body.familyItems).toMatchObject([{ id: receipt.id, json: { routeRev: 1 } }]);
        return Response.json({
          familyItems: [{ id: receipt.id, ver: receipt.ver, item: body.familyItems[0] }],
        });
      }
      sent.push('grade');
      expect(body.records).toMatchObject([{ clientId: receipt.id, ver: grade.ver }]);
      return Response.json({
        accepted: authorRemoved ? [] : [{ clientId: receipt.id, ver: grade.ver }],
        dropped: authorRemoved ? [{ clientId: receipt.id, reason: 'bad activity evidence' }] : [],
        gone: [],
      });
    }),
  );
  try {
    await pushOutbox(repo);
    expect(sent).toEqual([]);
    expect(await repo.countOutbox()).toBe(1);
    expect(await repo.listPendingFamilyItems()).toMatchObject([{ id: receipt.id }]);
    if (authorRemoved) {
      await repo.saveFamilyItem({
        id: 'note-reply',
        familyId,
        memberId,
        type: 'note',
        json: replyNote,
        deleted: false,
      });
    }
    await repo.applyPull({
      cursor: 100,
      members: [],
      progress: [],
      keyStats: [],
      records: [],
      deleted: authorRemoved ? ['author'] : [],
      familyItems: authorRemoved
        ? []
        : [
            {
              id: 'route',
              familyId,
              memberId: 'author',
              type: 'routebook',
              json: { rev: 2 },
              ver: 2,
              createdAt: 1,
              updatedAt: 2,
              deleted: false,
            },
          ],
    });
    await pushOutbox(repo);
    expect(sent).toEqual(authorRemoved ? ['grade'] : ['receipt', 'grade']);
    expect(await repo.countOutbox()).toBe(0);
    expect(await repo.listPendingFamilyItems()).toEqual([]);
    if (authorRemoved) {
      expect(await repo.getMeta('memberDeletions')).toMatchObject({ author: 'removed' });
      expect(await repo.runSyncInfo(grade.clientId, memberId)).toEqual({
        status: 'rejected',
        reason: 'route book item removed',
      });
      expect(await repo.listSessions(memberId)).toMatchObject([
        { clientId: grade.clientId, ver: grade.ver, score: grade.score },
      ]);
      const drafts = await repo.listRejectedFamilyItems(memberId);
      expect(drafts.find(({ item }) => item.id === receipt.id)).toMatchObject({
        reason: 'family item removed',
        item: { json: receipt.json },
      });
      expect(drafts.find(({ item }) => item.id === 'note-reply')).toMatchObject({
        reason: 'family item removed',
        item: { json: replyNote },
      });
    } else {
      expect(await repo.runSyncStatus(grade.clientId, memberId)).toBe('synced');
      expect(await repo.listRejectedFamilyItems(memberId)).toEqual([]);
    }
  } finally {
    repo.db.close();
    vi.unstubAllGlobals();
  }
});

it('同名局号的拒收只影响实际待传成员，迟到的另一成员回执不能删除队列', async () => {
  const repo = new Repo(await openDb({}, 'ack-owner'));
  const first = rec('alpha', 1);
  const second = { ...rec('bravo', 1), clientId: first.clientId };
  try {
    await repo.saveResult(first.memberId, {
      session: { ...first, profileId: first.memberId, perKey: {} },
    });
    await repo.saveResult(second.memberId, {
      session: { ...second, profileId: second.memberId, perKey: {} },
      outbox: { ...second, rec: { ...second } },
    });
    await repo.ackOutbox([
      {
        memberId: first.memberId,
        clientId: first.clientId,
        ver: first.ver,
        reason: 'stale rejection',
      },
    ]);
    expect(await repo.countOutbox()).toBe(1);
    await repo.ackOutbox([
      {
        memberId: second.memberId,
        clientId: second.clientId,
        ver: second.ver,
        reason: 'bad activity evidence',
      },
    ]);
    expect(await repo.countOutbox()).toBe(0);
    expect((await repo.listSessions(first.memberId))[0]?.syncRejection).toBeUndefined();
    expect((await repo.progressSessions(first.memberId))[0]?.syncRejection).toBeUndefined();
    expect((await repo.listSessions(second.memberId))[0]?.syncRejection).toBe(
      'bad activity evidence',
    );
    expect(await repo.runSyncStatus(first.clientId, first.memberId)).toBe('synced');
    expect(await repo.runSyncStatus(second.clientId, second.memberId)).toBe('rejected');
  } finally {
    repo.db.close();
  }
});
