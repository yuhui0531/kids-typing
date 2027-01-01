// 练习明细是原始数据，进步和结算读取同一事务维护的本机摘要。by AI.Coding
import type { IDBPTransaction, StoreNames } from 'idb';
import { isEffective, isIme, isSample } from '../engine/metrics';
import { POSTCARD } from '../engine/postcard';
import { DAY, dayStart, weekStart } from '../engine/time';
import type { DB, Meta, Schema, SessionRec } from './db';

export const HISTORY_STORES = ['historyRows', 'historyDays'] as const;
const REBUILD_BATCH = 256;
const SOURCE_BATCH = 768;
const REPAIR_RETRY_MS = 60_000;
const sourceStores = ['sessions', 'meta', ...HISTORY_STORES] as const;
type Stores = readonly StoreNames<Schema>[];
type WriteTx = Pick<IDBPTransaction<Schema, Stores, 'readwrite'>, 'objectStore'>;
type ReadTx = Pick<IDBPTransaction<Schema, Stores, 'readonly'>, 'objectStore'>;
export type HistoryUse =
  'trend' | 'feedback' | 'mail' | 'growth' | 'award' | 'complete' | 'timedPosture';

export interface HistoryRow extends SessionRec {
  id: number;
  uses: [string, HistoryUse, number][];
}

export interface HistoryDay {
  profileId: string;
  day: number;
  practice: number;
  ms: Record<SessionRec['kind'], number>;
}

export interface ProgressOverview {
  days: ReadonlySet<number>;
  kinds: HistoryDay['ms'];
  recent: readonly SessionRec[];
  trend: readonly SessionRec[];
  growthCount: number;
  feedback: readonly SessionRec[];
  mail: readonly SessionRec[];
  mailCount: number;
  latest: readonly SessionRec[];
}

const emptyTimes = (): HistoryDay['ms'] => ({ lesson: 0, drill: 0, game: 0, activity: 0 });
const profileRange = (id: string, start = 0) => IDBKeyRange.bound([id, start], [id, Infinity]);
const rangeFor = (profileId: string, use: HistoryUse) =>
  IDBKeyRange.bound([profileId, use, 0], [profileId, use, Infinity]);
const memberKey = (profileId: string) => `history-member:${profileId}` as const;
type HistoryMember = Meta[ReturnType<typeof memberKey>];
const growthKinds = new Set(['shadow-lab', 'proofread', 'route-book']);
const awardKinds = new Set(['shells', 'shadow-lab', 'proofread']);
const isGrowthRecord = (row: SessionRec) => row.kind === 'activity' && growthKinds.has(row.refId);
const showsTrend = (row: SessionRec) =>
  row.wpm > 0 && row.refId !== POSTCARD && isSample(row) && !isIme(row);
const showsFeedback = (row: SessionRec) =>
  (row.kind === 'lesson' || row.kind === 'drill') &&
  row.complete &&
  (row.unhintedKeys || row.sessionConfusions);

/** 逐键只保存进步亮点所用的次数。原始按键、雨滴和出海重放继续在原记录中。 */
export function projectHistory(s: SessionRec, id: number): HistoryRow {
  const {
    profileId,
    kind,
    refId,
    startedAt,
    durationMs,
    complete,
    targetChars,
    firstTryCorrect,
    extraErrors,
    accuracy,
    cpm,
    wpm,
    maxCombo,
    score,
    coral,
    suspicious,
    syncRejection,
    activityPassed,
    posture,
    medianMs,
    postcard,
    clientId,
    alwaysHint,
    unhintedKeys,
    sessionConfusions,
  } = s;
  const uses: HistoryUse[] = [];
  if (complete) uses.push('complete');
  if (complete && posture && medianMs) uses.push('timedPosture');
  if (showsTrend(s)) uses.push('trend');
  if (showsFeedback(s)) uses.push('feedback');
  if (complete && postcard) uses.push('mail');
  if (kind === 'activity') {
    if (growthKinds.has(refId)) uses.push('growth');
    // 影子实验的旧失败与提示仍可能影响授章，所以保留其按需重放入口。
    if (s.activity && awardKinds.has(refId)) uses.push('award');
  }
  return {
    id,
    profileId,
    kind,
    refId,
    startedAt,
    durationMs,
    complete,
    targetChars,
    firstTryCorrect,
    extraErrors,
    accuracy,
    cpm,
    wpm,
    maxCombo,
    ...(score !== undefined && { score }),
    ...(coral && { coral }),
    ...(suspicious !== undefined && { suspicious }),
    ...(syncRejection && { syncRejection }),
    ...(activityPassed !== undefined && { activityPassed }),
    ...(posture && { posture }),
    ...(medianMs !== undefined && { medianMs }),
    ...(postcard && { postcard }),
    ...(clientId && { clientId }),
    ...(alwaysHint !== undefined && { alwaysHint }),
    ...(unhintedKeys && { unhintedKeys }),
    ...(sessionConfusions && { sessionConfusions }),
    perKey: Object.fromEntries(
      Object.entries(s.perKey ?? {}).map(([key, { n, err }]) => [key, { n, err }]),
    ),
    uses: uses.map((use) => [profileId, use, startedAt]),
  };
}

function countDay(days: Map<string, HistoryDay>, row: SessionRec, delta: 1 | -1) {
  const effective = isEffective(row);
  if (!effective && row.kind !== 'game') return;
  const profileId = row.profileId,
    day = dayStart(row.startedAt);
  const key = JSON.stringify([profileId, day]);
  const total = days.get(key) ?? { profileId, day, practice: 0, ms: emptyTimes() };
  if (effective) total.practice += delta;
  total.ms[row.kind] += row.durationMs * delta;
  days.set(key, total);
}

type RowChange = { previous?: HistoryRow; next?: HistoryRow };

async function applyRowChanges(tx: WriteTx, changes: readonly RowChange[], revision?: string) {
  const rows = tx.objectStore('historyRows');
  const days = tx.objectStore('historyDays');
  const meta = tx.objectStore('meta');
  const dayChanges = new Map<string, HistoryDay>();
  const counts = new Map<string, number>();
  const writes: Promise<unknown>[] = [];
  for (const { previous, next } of changes) {
    if (previous) {
      countDay(dayChanges, previous, -1);
      counts.set(previous.profileId, (counts.get(previous.profileId) ?? 0) - 1);
    }
    if (next) {
      countDay(dayChanges, next, 1);
      counts.set(next.profileId, (counts.get(next.profileId) ?? 0) + 1);
      writes.push(Promise.resolve().then(() => rows.put(next)));
    } else if (previous) writes.push(Promise.resolve().then(() => rows.delete(previous.id)));
  }
  for (const delta of dayChanges.values()) {
    if (!delta.practice && Object.values(delta.ms).every((ms) => !ms)) continue;
    const key: [string, number] = [delta.profileId, delta.day];
    writes.push(
      days.get(key).then(async (saved) => {
        const day = saved ?? { ...delta, practice: 0, ms: emptyTimes() };
        day.practice += delta.practice;
        for (const kind of Object.keys(day.ms) as SessionRec['kind'][])
          day.ms[kind] += delta.ms[kind];
        if (!day.practice && Object.values(day.ms).every((ms) => Math.abs(ms) < 0.0001))
          await days.delete(key);
        else await days.put(day);
      }),
    );
  }
  for (const [profileId, delta] of counts) {
    const key = memberKey(profileId);
    writes.push(
      meta.get(key).then((saved) =>
        meta.put(
          {
            ...(saved as HistoryMember),
            count: ((saved as HistoryMember)?.count ?? 0) + delta,
            revision: revision ?? crypto.randomUUID(),
          },
          key,
        ),
      ),
    );
  }
  const total = [...counts.values()].reduce((count, delta) => count + delta, 0);
  if (total)
    writes.push(
      meta
        .get('historyCount')
        .then((count) => meta.put(((count as number | undefined) ?? 0) + total, 'historyCount')),
    );
  await Promise.all(writes);
}

export async function replaceHistory(tx: WriteTx, record: SessionRec, id: number) {
  const meta = tx.objectStore('meta');
  const [previous, member] = await Promise.all([
    tx.objectStore('historyRows').get(id),
    meta.get(memberKey(record.profileId)) as Promise<HistoryMember>,
  ]);
  if (member?.deferred) {
    await meta.put(touchDeferred(member, previous !== undefined), memberKey(record.profileId));
    return;
  }
  const next = projectHistory(record, id);
  const revision = crypto.randomUUID();
  await applyRowChanges(tx, [{ previous, next }], revision);
  return { next, revision, before: member?.revision, previous };
}

/** 下载页可能有数千局；同日增量合并后只更新一次日桶与成员计数。 */
export async function replaceHistoryBatch(
  tx: WriteTx,
  records: readonly { session: SessionRec; id: number }[],
) {
  const rows = tx.objectStore('historyRows');
  const unique = new Map(records.map(({ session, id }) => [id, session]));
  const meta = tx.objectStore('meta');
  const members = new Set(records.map(({ session }) => session.profileId));
  const [source, markers] = await Promise.all([
    Promise.all(
      [...unique].map(async ([id, session]) => ({ id, session, previous: await rows.get(id) })),
    ),
    Promise.all(
      [...members].map(
        async (id) => [id, (await meta.get(memberKey(id))) as HistoryMember] as const,
      ),
    ),
  ]);
  const deferred = new Map(markers.filter(([, marker]) => marker?.deferred));
  const changes: RowChange[] = [];
  const touched = new Map<string, NonNullable<HistoryMember>>();
  for (const { id, session, previous } of source) {
    const member = touched.get(session.profileId) ?? deferred.get(session.profileId);
    if (member?.deferred)
      touched.set(session.profileId, touchDeferred(member, previous !== undefined));
    else changes.push({ previous, next: projectHistory(session, id) });
  }
  await Promise.all([...touched].map(([id, marker]) => meta.put(marker, memberKey(id))));
  await applyRowChanges(tx, changes);
}

function touchDeferred(
  member: NonNullable<HistoryMember>,
  replaced: boolean,
): NonNullable<HistoryMember> {
  return { ...member, deferred: crypto.randomUUID(), ...(replaced && { dirty: true }) };
}

export async function removeHistory(tx: WriteTx, id: number) {
  const previous = await tx.objectStore('historyRows').get(id);
  if (previous) await applyRowChanges(tx, [{ previous }]);
}

export async function removeMemberHistory(tx: WriteTx, profileId: string) {
  const rows = tx.objectStore('historyRows');
  const meta = tx.objectStore('meta');
  const [deleted, total] = await Promise.all([
    meta.get(memberKey(profileId)) as Promise<HistoryMember>,
    meta.get('historyCount') as Promise<Meta['historyCount']>,
  ]);
  for (const id of await rows.index('byProfile').getAllKeys(profileRange(profileId, -Infinity)))
    await rows.delete(id);
  await tx.objectStore('historyDays').delete(profileRange(profileId, -Infinity));
  await meta.delete(memberKey(profileId));
  if (deleted?.count) await meta.put((total ?? 0) - deleted.count, 'historyCount');
}

// Chromium 对含大答卷的对象仓库 count() 可能遍历整库。版本号覆盖所有业务增删改，
// 自增尾键额外识别直接追加的旧入口。仅复用同一连接、同一版本下实际数过的总量。
const countsByConnection = new WeakMap<DB, SourceVersion & { count: number }>();
async function countedSessions(tx: ReadTx) {
  const sessions = tx.objectStore('sessions');
  const known = countsByConnection.get(sessions.transaction.db);
  const version = await sourceVersion(tx);
  if (known && known.last === version.last && known.revision === version.revision)
    return known.count;
  const count = await sessions.count();
  countsByConnection.set(sessions.transaction.db, { ...version, count });
  return count;
}

async function sizes(tx: ReadTx, profileId: string) {
  const sessions = tx.objectStore('sessions');
  const meta = tx.objectStore('meta');
  const [sourceTotal, projectedTotal, member] = await Promise.all([
    countedSessions(tx),
    meta.get('historyCount') as Promise<Meta['historyCount']>,
    meta.get(memberKey(profileId)) as Promise<HistoryMember>,
  ]);
  const projected = member?.count ?? 0;
  if (sourceTotal === (projectedTotal ?? 0))
    return { source: projected, projected, revision: member?.revision, deferred: member?.deferred };
  // 只在还有 v6/旧入口记录待接入时扫该成员索引；其他成员不读取原始明细。
  const source = await sessions.index('byProfile').count(profileRange(profileId, -Infinity));
  return { source, projected, revision: member?.revision, deferred: member?.deferred };
}

export async function historyIsReady(db: DB, profileId: string) {
  const tx = db.transaction(sourceStores);
  const { source, projected, deferred } = await sizes(tx, profileId);
  await tx.done;
  return { ready: source === projected && !deferred, count: source };
}

/** 当前批只克隆有限的原记录；连续主键一次读回，稀疏主键的区间并行发出。 */
async function readIdBatch<T extends { id?: number }>(
  store: { getAll(query: IDBKeyRange, count?: number): Promise<T[]> },
  ids: readonly number[],
) {
  const ranges: Promise<T[]>[] = [];
  for (let offset = 0; offset < ids.length;) {
    const first = ids[offset++]!;
    let last = first;
    while (offset < ids.length && ids[offset]! === last + 1 && ids[offset]! - first < SOURCE_BATCH)
      last = ids[offset++]!;
    ranges.push(store.getAll(IDBKeyRange.bound(first, last), last - first + 1));
  }
  const wanted = new Set(ids);
  return (await Promise.all(ranges)).flat().filter((row) => wanted.has(row.id!));
}

/** 原记录只读回退使用同一个事务。主键分页不依赖时间戳唯一，也不接触其他成员的输出。 */
async function visitSource(
  tx: ReadTx,
  profileId: string,
  consume: (row: SessionRec) => void,
  selectedIds?: readonly number[],
) {
  const sessions = tx.objectStore('sessions');
  const ids =
    selectedIds ??
    (await sessions.index('byProfile').getAllKeys(profileRange(profileId))).sort((a, b) => a - b);
  for (let start = 0; start < ids.length; start += SOURCE_BATCH) {
    const part = await readIdBatch(sessions, ids.slice(start, start + SOURCE_BATCH));
    for (const row of part) if (row.profileId === profileId) consume(row);
  }
}

/** v6 升级及旧入口直接追加的对账，只读取缺少摘要的答卷并限制每次事务的大小。 */
async function rebuildHistory(
  db: DB,
  profileId: string,
  legacyRefresh: boolean,
  seed?: MigrationSeed,
) {
  const range = profileRange(profileId, -Infinity);
  const reader = db.transaction(sourceStores);
  // 升级预读已拿到该成员所有主键，版本未变时不再扫一次大索引。
  const preparedKeys = seed && seed.complete && (await matchesSource(reader, seed));
  const [source, projected, member] = await Promise.all([
    preparedKeys && seed
      ? [...seed.rows.keys()]
      : reader.objectStore('sessions').index('byProfile').getAllKeys(range),
    reader.objectStore('historyRows').index('byProfile').getAllKeys(range),
    reader.objectStore('meta').get(memberKey(profileId)) as Promise<HistoryMember>,
  ]);
  await reader.done;
  const sourceIds = new Set(source),
    projectedIds = new Set(projected);
  const replaceExisting = legacyRefresh || member?.dirty;
  const changed = [
    ...source.filter((id) => replaceExisting || !projectedIds.has(id)),
    ...projected.filter((id) => !sourceIds.has(id)),
  ].sort((a, b) => a - b);
  for (let start = 0; start < changed.length; start += REBUILD_BATCH) {
    const tx = db.transaction(sourceStores, 'readwrite');
    const batch = changed.slice(start, start + REBUILD_BATCH);
    try {
      // 每批写入前在同一事务核对原件。跨窗口改写、删除或新增后不再使用预读值。
      if (seed && !(await matchesSource(tx, seed))) seed = undefined;
      const prepared = seed?.rows;
      const [records, old] = await Promise.all([
        readIdBatch(
          tx.objectStore('sessions'),
          prepared ? batch.filter((id) => !prepared.has(id)) : batch,
        ),
        readIdBatch(tx.objectStore('historyRows'), batch),
      ]);
      const current = new Map(records.map((row) => [row.id!, row]));
      const projection = new Map(old.map((row) => [row.id, row]));
      const changes: RowChange[] = [];
      for (const id of batch) {
        const thin = prepared?.get(id);
        const row = thin ?? current.get(id);
        const previous = projection.get(id);
        if (row?.profileId === profileId) {
          if (!previous || replaceExisting)
            changes.push({ previous, next: thin ?? projectHistory(row, id) });
        } else if (previous?.profileId === profileId) changes.push({ previous });
      }
      await applyRowChanges(tx, changes);
      await tx.done;
    } catch (error) {
      // 同步配额错误也必须中止已排队的本批写入。之前提交的完整批次保留供下次继续。
      try {
        tx.abort();
      } catch {
        /* 事务可能已经自动中止。 */
      }
      await tx.done.catch(() => {});
      throw error;
    }
  }
  if (member?.deferred) {
    const tx = db.transaction(sourceStores, 'readwrite');
    const meta = tx.objectStore('meta');
    const key = memberKey(profileId);
    const [source, latest] = await Promise.all([
      tx.objectStore('sessions').index('byProfile').count(range),
      meta.get(key) as Promise<HistoryMember>,
    ]);
    if (latest && latest.deferred === member.deferred && latest.count === source)
      await meta.put({ count: latest.count, revision: latest.revision }, key);
    await tx.done;
  }
}

async function latest(tx: ReadTx, profileId: string, use: HistoryUse, limit: number) {
  const rows: HistoryRow[] = [];
  let cursor = await tx
    .objectStore('historyRows')
    .index('byUse')
    .openCursor(rangeFor(profileId, use), 'prev');
  while (cursor) {
    rows.push(cursor.value);
    if (rows.length >= limit) break;
    cursor = await cursor.continue();
  }
  return rows;
}

/** 邮袋原顺序为投递时间倒序，同一毫秒保留主键升序。 */
async function latestMail(tx: ReadTx, profileId: string, limit: number) {
  const index = tx.objectStore('historyRows').index('byUse');
  const rows: HistoryRow[] = [];
  let cursor = await index.openKeyCursor(rangeFor(profileId, 'mail'), 'prevunique');
  while (cursor && rows.length < limit) {
    rows.push(...(await index.getAll(IDBKeyRange.only(cursor.key), limit - rows.length)));
    if (rows.length >= limit) break;
    cursor = await cursor.continue();
  }
  return rows;
}

async function withEvidence(
  tx: ReadTx,
  rows: HistoryRow[],
  match: (id: string) => boolean = () => true,
) {
  // 读取勋章证据时只改副本。缓存中不能常驻活动重放，或把上次查询的证据带给下次。
  const relevant: number[] = [];
  rows.forEach((row, i) => {
    if (match(row.refId) && row.uses.some(([, use]) => use === 'award')) relevant.push(i);
  });
  if (!relevant.length) return rows;
  const result = rows.slice();
  for (let start = 0; start < relevant.length; start += REBUILD_BATCH) {
    await Promise.all(
      relevant.slice(start, start + REBUILD_BATCH).map(async (i) => {
        const row = rows[i]!;
        const source = await tx.objectStore('sessions').get(row.id);
        if (source?.activity) result[i] = { ...row, activity: source.activity };
      }),
    );
  }
  return result;
}

function requiredAwards(badges?: Readonly<Record<string, number>>) {
  if (!badges) return (id: string) => awardKinds.has(id);
  const needs = new Set<string>();
  if (badges['island-shell-postman'] === undefined) needs.add('shells');
  if (
    badges['island-light-observer'] === undefined ||
    badges['island-shadow-transfer'] === undefined
  )
    needs.add('shadow-lab');
  if (
    badges['island-number-lens'] === undefined ||
    badges['island-meaning-detective'] === undefined
  )
    needs.add('proofread');
  return (id: string) => needs.has(id);
}

function summarizeDays(daily: Iterable<HistoryDay>) {
  const days = new Set<number>();
  const kinds = emptyTimes();
  for (const row of daily) {
    if (row.practice > 0) days.add(row.day);
    for (const kind of Object.keys(kinds) as SessionRec['kind'][]) kinds[kind] += row.ms[kind];
  }
  for (const kind of Object.keys(kinds) as SessionRec['kind'][]) kinds[kind] /= 60_000;
  return { days, kinds };
}

const newestFirst = (a: SessionRec, b: SessionRec) =>
  b.startedAt - a.startedAt || (b.id ?? 0) - (a.id ?? 0);
const mailFirst = (a: SessionRec, b: SessionRec) =>
  b.startedAt - a.startedAt || (a.id ?? 0) - (b.id ?? 0);

function keepLatest(
  rows: HistoryRow[],
  source: SessionRec,
  compact: () => HistoryRow,
  limit: number,
  order = newestFirst,
) {
  if (rows.length === limit && order(source, rows[limit - 1]!) >= 0) return;
  rows.push(compact());
  rows.sort(order);
  if (rows.length > limit) rows.pop();
}

/** 迁移未完也能显示完整统计。每批只保留概要实际需要的轻字段。 */
async function overviewFromSource(
  tx: ReadTx,
  profileId: string,
  now: number,
  growthIds: number[],
  seed?: Map<number, HistoryRow>,
): Promise<ProgressOverview> {
  const daily = new Map<string, HistoryDay>();
  const recent: HistoryRow[] = [],
    feedback: HistoryRow[] = [],
    trend: HistoryRow[] = [];
  const mail: HistoryRow[] = [],
    complete: HistoryRow[] = [],
    posture: HistoryRow[] = [];
  let mailCount = 0;
  const from = weekStart(now) - 28 * DAY;
  await visitSource(tx, profileId, (source) => {
    let row: HistoryRow | undefined;
    const thin = () => (row ??= projectHistory(source, source.id!));
    if (seed) seed.set(source.id!, thin());
    countDay(daily, source, 1);
    if (source.startedAt >= from) recent.push(thin());
    if (showsFeedback(source)) feedback.push(thin());
    if (showsTrend(source)) keepLatest(trend, source, thin, 20);
    if (isGrowthRecord(source)) growthIds.push(source.id!);
    if (source.complete) {
      keepLatest(complete, source, thin, 5);
      if (source.posture && source.medianMs) keepLatest(posture, source, thin, 5);
      if (source.postcard) {
        mailCount++;
        keepLatest(mail, source, thin, 5, mailFirst);
      }
    }
  });
  const latest = [...new Map([...complete, ...posture].map((row) => [row.id, row])).values()];
  return {
    ...summarizeDays([...daily.values()].sort((a, b) => a.day - b.day)),
    recent: recent.sort((a, b) => newestFirst(b, a)),
    feedback: feedback.sort((a, b) => newestFirst(b, a)),
    trend: trend.reverse(),
    growthCount: growthIds.length,
    mail,
    mailCount,
    latest: latest.sort((a, b) => newestFirst(b, a)),
  };
}

async function rowsFromSource(
  tx: ReadTx,
  profileId: string,
  include: (row: SessionRec) => boolean,
  evidence: (id: string) => boolean,
  selectedIds?: readonly number[],
) {
  const rows: HistoryRow[] = [];
  await visitSource(
    tx,
    profileId,
    (source) => {
      if (!include(source)) return;
      const row = projectHistory(source, source.id!);
      if (source.kind === 'activity' && source.activity && evidence(source.refId))
        row.activity = source.activity;
      rows.push(row);
    },
    selectedIds,
  );
  return rows.sort((a, b) => newestFirst(b, a));
}

async function sourceVersion(tx: ReadTx | WriteTx) {
  const [cursor, revision] = await Promise.all([
    tx.objectStore('sessions').openKeyCursor(null, 'prev'),
    tx.objectStore('meta').get('historyRevision') as Promise<Meta['historyRevision']>,
  ]);
  return { last: cursor?.primaryKey, revision };
}

type SourceVersion = Awaited<ReturnType<typeof sourceVersion>>;
type MigrationSeed = SourceVersion & { rows: Map<number, HistoryRow>; complete: boolean };
async function matchesSource(tx: ReadTx | WriteTx, saved: SourceVersion) {
  const current = await sourceVersion(tx);
  return current.last === saved.last && current.revision === saved.revision;
}

// 只留最近一个成员，限制条数与逐键明细量。超出预算仍从投影读取完整结果。
const MAX_CACHED_ROWS = 4096;
const MAX_CACHED_KEYS = 32768;
const keyCount = (row: HistoryRow) => Object.keys(row.perKey ?? {}).length;

/** 每个 Repo 的读取合并同一成员的补建，跨标签由 IndexedDB 写事务串行核对。 */
export class PracticeHistory {
  private migrating?: SourceVersion & {
    id: string;
    week: number;
    overview: ProgressOverview;
    ids: number[];
  };
  private rebuilding = new Map<string, Promise<boolean>>();
  private retryRepairAt = new Map<string, number>();
  private legacyEpoch = 0;
  private memberLegacyEpoch = new Map<string, number>();
  private epoch = 0;
  private cachedHistory?: { id: string; revision?: string; keys: number; rows: HistoryRow[] };
  private growthSource?: SourceVersion & { id: string; ids: readonly number[] };

  constructor(private db: DB) {}

  invalidate(legacy = false, reason: 'release' | 'refresh' = 'release') {
    this.epoch++;
    if (legacy || reason === 'release') this.cachedHistory = undefined;
    this.growthSource = undefined;
    if (legacy) {
      countsByConnection.delete(this.db);
      this.legacyEpoch++;
      this.migrating = undefined;
    }
  }

  private needsLegacyRepair(profileId: string) {
    return (this.memberLegacyEpoch.get(profileId) ?? 0) < this.legacyEpoch;
  }

  async defer(profileId: string): Promise<boolean> {
    this.retryRepairAt.set(profileId, Date.now() + REPAIR_RETRY_MS);
    try {
      const tx = this.db.transaction('meta', 'readwrite');
      const key = memberKey(profileId);
      const [member, deletions] = await Promise.all([
        tx.store.get(key) as Promise<HistoryMember>,
        tx.store.get('memberDeletions') as Promise<Meta['memberDeletions']>,
      ]);
      if (deletions?.[profileId] === 'removed') {
        await tx.done;
        return false;
      }
      if (!member?.deferred)
        await tx.store.put(
          {
            ...(member ?? { count: 0, revision: crypto.randomUUID() }),
            deferred: crypto.randomUUID(),
          },
          key,
        );
      await tx.done;
      return true;
    } catch {
      // 连暂缓标记都无法落盘时保留现有失败处理，不能假定原始成绩可写。
      return false;
    }
  }

  /** 首次接入旧档只解码一遍。先交付完整概览，再分批落盘，避免点进进步页再读大答卷。 */
  async prepareMigration(profileId: string, now: number, expectedCount?: number) {
    if (
      this.rebuilding.has(profileId) ||
      this.needsLegacyRepair(profileId) ||
      (this.retryRepairAt.get(profileId) ?? 0) > Date.now()
    )
      return;
    const epoch = this.epoch;
    const tx = this.db.transaction(sourceStores);
    const version = await sourceVersion(tx);
    const ids: number[] = [];
    // 只短暂保留轻字段，超大库仍按原方式分批重建。
    const count = expectedCount ?? (await countedSessions(tx));
    const rows = count <= 16000 ? new Map<number, HistoryRow>() : undefined;
    const overview = await overviewFromSource(tx, profileId, now, ids, rows);
    await tx.done;
    if (epoch !== this.epoch) return;
    const snapshot = { ...version, id: profileId, week: weekStart(now), overview, ids };
    this.migrating = snapshot;
    void this.repair(
      profileId,
      rows && { ...version, rows, complete: rows.size === count },
    )?.finally(() => {
      if (this.migrating === snapshot) this.migrating = undefined;
    });
  }

  private repair(profileId: string, seed?: MigrationSeed) {
    const existing = this.rebuilding.get(profileId);
    if (existing) return existing;
    if ((this.retryRepairAt.get(profileId) ?? 0) > Date.now()) return;
    const legacy = this.needsLegacyRepair(profileId);
    const epoch = this.legacyEpoch;
    const pending = rebuildHistory(this.db, profileId, legacy, seed)
      .then(
        () => {
          if (legacy) this.memberLegacyEpoch.set(profileId, epoch);
          this.retryRepairAt.delete(profileId);
          return true;
        },
        async (error) => {
          // 派生数据写不进去时继续读取原始历史；同一页面不反复争用空间。
          if (error instanceof Error && error.name === 'QuotaExceededError')
            await this.defer(profileId);
          else this.retryRepairAt.set(profileId, Date.now() + REPAIR_RETRY_MS);
          return false;
        },
      )
      .finally(() => this.rebuilding.delete(profileId));
    this.rebuilding.set(profileId, pending);
    return pending;
  }

  private async read<T>(
    profileId: string,
    query: (tx: ReadTx, count: number, revision?: string) => Promise<T>,
    raw: (tx: ReadTx) => Promise<T>,
    readWhileRepairing = false,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const tx = this.db.transaction(sourceStores);
      const legacy = this.needsLegacyRepair(profileId);
      const alreadyRepairing = this.rebuilding.has(profileId);
      if (!legacy && !(readWhileRepairing && alreadyRepairing)) {
        const { source, projected, revision, deferred } = await sizes(tx, profileId);
        if (source === projected && !deferred) {
          const value = await query(tx, source, revision);
          await tx.done;
          return value;
        }
      }
      if (readWhileRepairing) {
        const value = await raw(tx);
        await tx.done;
        if (!alreadyRepairing) void this.repair(profileId);
        return value;
      }
      await tx.done;
      if (!(await this.repair(profileId))) break;
    }
    const tx = this.db.transaction(sourceStores);
    const value = await raw(tx);
    await tx.done;
    return value;
  }

  /** 仅在本次写事务成功后推进已读版本。其他写入改变版本时，下一次读取自动回到索引。 */
  committed(change: Awaited<ReturnType<typeof replaceHistory>>) {
    const cache = this.cachedHistory;
    if (!cache || !change || !change.before || change.before !== cache.revision) return;
    const { next, previous, revision } = change;
    if (cache.id !== next.profileId || next.startedAt < 0) return;
    const keys = cache.keys + keyCount(next) - (previous ? keyCount(previous) : 0);
    if (keys > MAX_CACHED_KEYS || (!previous && cache.rows.length >= MAX_CACHED_ROWS)) {
      this.cachedHistory = undefined;
      return;
    }
    const rows = previous ? cache.rows.filter((row) => row.id !== next.id) : cache.rows.slice();
    if (previous && rows.length === cache.rows.length) return;
    // 旧结果可能仍被进步页持有，不能原地修改；同一毫秒按主键升序。
    const at = rows.findLastIndex((row) => newestFirst(next, row) <= 0);
    // 旧浏览器不支持克隆时放弃复用，不能让已提交的成绩显示保存失败。
    try {
      rows.splice(at + 1, 0, structuredClone(next));
    } catch {
      this.cachedHistory = undefined;
      return;
    }
    this.cachedHistory = { id: cache.id, keys, rows, revision };
  }

  /** 同步回到地图时复用已校验的投影，未补齐或版本不符仍读原件。 */
  async cachedRows(profileId: string): Promise<readonly HistoryRow[] | undefined> {
    const cache = this.cachedHistory;
    if (!cache?.revision || cache.id !== profileId || this.needsLegacyRepair(profileId)) return;
    const tx = this.db.transaction(sourceStores);
    const { source, projected, revision, deferred } = await sizes(tx, profileId);
    await tx.done;
    if (
      cache === this.cachedHistory &&
      !deferred &&
      revision === cache.revision &&
      source === projected &&
      projected === cache.rows.length
    )
      return cache.rows;
  }

  all(
    profileId: string,
    badges?: Readonly<Record<string, number>>,
  ): Promise<readonly SessionRec[]> {
    const epoch = this.epoch;
    const evidence = requiredAwards(badges);
    return this.read(
      profileId,
      async (tx, count, revision) => {
        const cached = this.cachedHistory;
        if (
          cached &&
          cached.id === profileId &&
          cached.revision === revision &&
          cached.rows.length === count
        )
          return withEvidence(tx, cached.rows, evidence);
        const rows = await tx
          .objectStore('historyRows')
          .index('byProfile')
          .getAll(profileRange(profileId));
        if (epoch === this.epoch) {
          const keys =
            rows.length <= MAX_CACHED_ROWS
              ? rows.reduce((n, row) => n + keyCount(row), 0)
              : Infinity;
          this.cachedHistory =
            keys <= MAX_CACHED_KEYS && rows.length === count
              ? { id: profileId, revision, keys, rows }
              : undefined;
        }
        return withEvidence(tx, rows, evidence);
      },
      (tx) => rowsFromSource(tx, profileId, () => true, evidence),
    );
  }

  growth(profileId: string): Promise<readonly SessionRec[]> {
    const source = this.growthSource?.id === profileId ? this.growthSource : undefined;
    if (source) this.growthSource = undefined;
    const epoch = this.epoch;
    return this.read(
      profileId,
      async (tx) => {
        const uses = tx.objectStore('historyRows').index('byUse');
        return withEvidence(tx, await uses.getAll(rangeFor(profileId, 'growth')));
      },
      async (tx) => {
        const readGrowth = (ids?: readonly number[]) =>
          rowsFromSource(tx, profileId, isGrowthRecord, (id) => awardKinds.has(id), ids);
        if (source) {
          const { last, revision } = await sourceVersion(tx);
          if (epoch === this.epoch && last === source.last && revision === source.revision) {
            const rows = await readGrowth(source.ids);
            if (rows.length === source.ids.length) return rows;
          }
        }
        return readGrowth();
      },
      true,
    );
  }

  overview(profileId: string, now: number): Promise<ProgressOverview> {
    const epoch = this.epoch;
    return this.read(
      profileId,
      async (tx) => {
        const rows = tx.objectStore('historyRows');
        const uses = rows.index('byUse');
        const from = weekStart(now) - 28 * DAY;
        const [daily, recent, trend, growthCount, feedback, mail, mailCount, completions, timings] =
          await Promise.all([
            tx.objectStore('historyDays').getAll(profileRange(profileId)),
            rows.index('byProfile').getAll(profileRange(profileId, from)),
            latest(tx, profileId, 'trend', 20),
            uses.count(rangeFor(profileId, 'growth')),
            uses.getAll(rangeFor(profileId, 'feedback')),
            latestMail(tx, profileId, 5),
            uses.count(rangeFor(profileId, 'mail')),
            latest(tx, profileId, 'complete', 5),
            latest(tx, profileId, 'timedPosture', 5),
          ]);
        const latestRows = [
          ...new Map([...completions, ...timings].map((row) => [row.id, row])).values(),
        ].sort((a, b) => a.startedAt - b.startedAt || a.id - b.id);
        return {
          ...summarizeDays(daily),
          recent,
          trend: trend.reverse(),
          growthCount,
          feedback,
          mail,
          mailCount,
          latest: latestRows,
        };
      },
      async (tx) => {
        const saved = this.migrating;
        if (
          saved?.id === profileId &&
          saved.week === weekStart(now) &&
          (await matchesSource(tx, saved)) &&
          saved === this.migrating
        ) {
          if (saved.ids.length && epoch === this.epoch)
            this.growthSource = {
              id: profileId,
              ids: saved.ids,
              last: saved.last,
              revision: saved.revision,
            };
          return saved.overview;
        }
        const ids: number[] = [];
        const overview = await overviewFromSource(tx, profileId, now, ids);
        if (ids.length) {
          const version = await sourceVersion(tx);
          // 只接力本次概要找到的主键，成长证据在同版本的独立读取中取用。
          if (epoch === this.epoch) this.growthSource = { id: profileId, ...version, ids };
        }
        return overview;
      },
      true,
    );
  }
}
