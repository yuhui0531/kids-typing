// 家庭平台 API（同源 /api/*）。接口与权限见 docs/family-design.md 第 3、4 节。by AI.Coding
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { appendTombstone } from '../deploy/deletion-journal.mjs';
import { BASE_PULL_GENERATION } from '../deploy/sqlite-meta.mjs';
import { activityBadges, COLLECTIONS } from '../src/activities/index';
import { familyItemOut, familyItemStore } from './family-items.mjs';
import { tx } from './db.mjs';
import { compactDashboardDays } from './dashboard-days.mjs';
import {
  LIMITS,
  clientIp,
  csrfOk,
  hashSecret,
  limiter,
  newCode,
  newToken,
  normCode,
  sha256,
  verifySecret,
} from './security.mjs';
import {
  applyRecord,
  checkRecord,
  MAX_DURATION_MS,
  MAX_FUTURE_START_MS,
  recordOut,
} from './records.mjs';
import { leaderboard } from '../src/engine/metrics';
import {
  coinsFor,
  isGamificationPass,
  normalizeWear,
  ownsShopItem,
  SHOP,
  shopItemAvailable,
  wearSlotFor,
} from '../src/engine/combo';
import { CORAL_PASS } from '../src/engine/coral';
import {
  keycapBadge,
  keycapPurchaseItem,
  normalizeKeycaps,
} from '../src/engine/individual-keycaps';
import { POSTCARD } from '../src/engine/postcard';
import { dayStart, parseYmd, weekStart } from '../src/engine/time';
import { GAMES } from '../src/content/games';
import { FINGER_IDS } from '../src/engine/fingers';
import { isIslandStyle, missingThemes, themeItems, themeSlots } from '../src/engine/island-style';
import {
  isAvatarFrame,
  isMemberAvatar,
  isNicknameColor,
  MAX_NICKNAME_LENGTH,
  occupiedAppearance,
  SHOWCASE_LIMIT,
  visibleMemberAvatar,
} from '../src/engine/member-appearance';
import { MAX_POSTURE_CHECKS } from '../src/engine/posture';
import { BADGES } from '../src/content/badges';
import {
  evaluateIslandBadges,
  ISLAND_BADGE_SET,
  mergeVariantExposureMaps,
} from '../src/content/island-badges';
import { CHALLENGE_ID, LESSONS } from '../src/content/lessons';
import { adminRoutes } from './admin.mjs';
import { NOT_IME } from './dashboard.mjs';
import { createPullPager } from './pull-pages.mjs';

const DAY = 86400000;
export const SESSION_MS = 30 * DAY;
export const PIN_MS = 10 * 60000;
export const MAX_MEMBERS = 8;
const MAX_CHALLENGE_REPLAYS_PER_SYNC = 20;
const MAX_COLLECTION_CANDIDATES = 256;
const MAX_BODY = 6 * 1024 * 1024;
const OVERLAP_SLACK = 60000;
const GAME_IDS = new Set(GAMES.map((g) => g.id));

export class HttpError extends Error {
  constructor(status, error, extra) {
    super(error);
    this.status = status;
    this.extra = extra;
  }
}
const fail = (status, error, extra) => {
  throw new HttpError(status, error, extra);
};

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) fail(413, 'too large');
    chunks.push(c);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return fail(400, 'bad json');
  }
}

// ---------- 输入校验 ----------
const str = (x, min, max) =>
  typeof x === 'string' && x.trim().length >= min && x.trim().length <= max;
const ACCOUNT_RE = /^[a-z0-9_.-]{3,32}$/;
const PIN_RE = /^\d{4}$/;
const normAccount = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase();
const okPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128;
const retiredAvatars = new Set([
  'moonshadow-crow',
  'trinket-crow',
  'redberry-crow',
  'frostwing-crow',
]);
const okAvatar = (a) =>
  typeof a === 'string' && /^[a-z0-9_-]{1,32}$/i.test(a) && !retiredAvatars.has(a.toLowerCase());
const okNick = (n) => n === undefined || n === null || str(n, 0, MAX_NICKNAME_LENGTH);
const medalIds = new Set(BADGES.map((badge) => badge.id));
const shopBadge = new Map(SHOP.map((item) => [`own:${item.id}`, item]));
const themeBadge = new Map(themeItems.map((item) => [`own:${item.id}`, item]));
const MAX_FITTING_ITEMS = new Set(SHOP.map((item) => item.slot)).size + themeSlots.length;
const coralBadge = new Map(
  LESSONS.filter((lesson) => lesson.kind !== 'guide').map((lesson) => [
    `coral:${lesson.id}`,
    lesson.id,
  ]),
);

/** 返回归一化的穿戴，同时拒绝错放、未知物品等会被本机迁移忽略的输入。 */
function checkWear(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const wear = normalizeWear(raw);
  return Object.entries(raw).every(([slot, id]) => wearSlotFor(slot, id)) ? wear : null;
}

/** 上传装扮之前确认同一档案已拥有这些物品。 */
const hasWearItems = (wear, badges) => Object.values(wear).every((id) => ownsShopItem(id, badges));

/** 旧客户端以购买时点识别同次确认，个性键帽仍按键位单独结算。 */
function legacyFittingGroups(entries, badges, state) {
  const atGroups = new Map();
  for (const [key, at] of entries) {
    if ((!themeBadge.has(key) && !shopBadge.has(key)) || Object.hasOwn(badges, key)) continue;
    const group = atGroups.get(at) ?? [];
    group.push([key, at]);
    atGroups.set(at, group);
  }
  const wear = checkWear(state.wear);
  if (wear && isIslandStyle(state.islandStyle)) {
    const worn = new Set(Object.values(wear).map((id) => `own:${id}`));
    const themes = new Set(themeSlots.map((slot) => `own:theme-${state.islandStyle[slot]}`));
    const latest = [...atGroups].filter(([, group]) =>
      group.some(([key]) => worn.has(key) || themes.has(key)),
    );
    // 历史端的主题拥有、主题应用、单件应用各自推进时钟，不能用时差推断同一确认单。
    // 当两处尚未拥有的现选装扮一起上报时，保守合并相关组，其余独立时点仍照原顺序结算。
    if (
      latest.some(([, group]) => group.some(([key]) => worn.has(key))) &&
      latest.some(([, group]) => group.some(([key]) => themes.has(key)))
    ) {
      for (const [at] of latest) atGroups.delete(at);
      atGroups.set(
        latest[0][0],
        latest.flatMap(([, group]) => group),
      );
    }
  }
  // 通过首个按时间遍历到的成员结算，之后只跳过同组的拥有标记。
  const byKey = new Map();
  for (const group of atGroups.values()) {
    for (const [key] of group) byKey.set(key, group);
  }
  return byKey;
}

/** 新版试衣间只允许明确的主题和衣橱商品，并限制每批确认单数量。 */
function readFittingOrders(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 20) fail(400, 'bad fitting orders');
  const seen = new Set();
  return raw
    .map((order) => {
      const { id, at, items, wearAt, islandStyleAt } = order ?? {};
      if (
        typeof id !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
        seen.has(id) ||
        !Number.isSafeInteger(at) ||
        at < 0 ||
        [wearAt, islandStyleAt].some(
          (time) => time !== undefined && (!Number.isSafeInteger(time) || time < 0),
        ) ||
        !Array.isArray(items) ||
        items.length < 1 ||
        items.length > MAX_FITTING_ITEMS ||
        new Set(items).size !== items.length ||
        items.some(
          (id) =>
            typeof id !== 'string' || (!shopBadge.has(`own:${id}`) && !themeBadge.has(`own:${id}`)),
        )
      )
        fail(400, 'bad fitting order');
      seen.add(id);
      return { id, at, items: [...items].sort(), wearAt, islandStyleAt };
    })
    .sort((a, b) => a.at - b.at);
}

const POSTURE_CHECK_CLOCK_SKEW_MS = 5 * 60_000;

/** 家长观察是有界列表，时间最多允许设备快五分钟。 */
function validPostureChecks(checks, serverNow) {
  return (
    Array.isArray(checks) &&
    checks.length <= MAX_POSTURE_CHECKS &&
    checks.every(
      (c) =>
        c &&
        typeof c === 'object' &&
        !Array.isArray(c) &&
        Object.keys(c).length === 3 &&
        Number.isSafeInteger(c.at) &&
        c.at > 0 &&
        c.at <= 8.64e15 &&
        c.at <= serverNow + POSTURE_CHECK_CLOCK_SKEW_MS &&
        typeof c.lookedDown === 'boolean' &&
        Array.isArray(c.fingers) &&
        c.fingers.length <= FINGER_IDS.length &&
        new Set(c.fingers).size === c.fingers.length &&
        c.fingers.every((id) => FINGER_IDS.includes(id)),
    )
  );
}

/** 合并时移除旧版接收的超前观察，重试写入同一时间点会覆盖。 */
function mergePostureChecks(previous, incoming, serverNow) {
  const usable = previous.filter((c) => c.at <= serverNow + POSTURE_CHECK_CLOCK_SKEW_MS);
  const checks = new Map([...usable, ...incoming].map((check) => [check.at, check]));
  return [...checks.values()].sort((a, b) => a.at - b.at).slice(-MAX_POSTURE_CHECKS);
}

const SETTINGS = {
  sound: (v) => typeof v === 'boolean',
  voice: (v) => typeof v === 'boolean',
  animations: (v) => typeof v === 'boolean',
  nicknameColor: isNicknameColor,
  avatarFrame: isAvatarFrame,
  alwaysHint: (v) => typeof v === 'boolean',
  handDemo: (v) => typeof v === 'boolean',
  startChord: (v) => typeof v === 'boolean',
  checkShiftSide: (v) => typeof v === 'boolean',
  postureChecks: validPostureChecks,
  demoSpeed: (v) => ['slow', 'mid', 'fast'].includes(v),
  handOpacity: (v) => typeof v === 'number' && v >= 0.4 && v <= 1,
  readingMode: (v) => v === 'visual' || v === 'short',
};
/** 仅返回可由家长修改且通过校验的设置。 */
function checkSettings(s, serverNow) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'wear') {
      const wear = checkWear(v);
      if (!wear) return null;
      out.wear = wear;
    } else {
      if (!Object.hasOwn(SETTINGS, k) || !SETTINGS[k](v, serverNow)) return null;
      out[k] = v;
    }
  }
  return out;
}
export const DEFAULT_SETTINGS = {
  sound: true,
  voice: false,
  animations: true,
  startChord: true,
  checkShiftSide: true,
};

export { recordOut };

// ---------- 行 → 接口形状 ----------
/** 旧库读出时即使用新部位，下次写入设置时保存归一化结果。 */
function memberSettings(m) {
  const settings = JSON.parse(m.settings_json);
  if (settings.wear !== undefined) settings.wear = normalizeWear(settings.wear);
  if (settings.individualKeycaps !== undefined)
    settings.individualKeycaps = normalizeKeycaps(settings.individualKeycaps);
  return settings;
}

/** 海岛主题、装扮心愿、阅读偏好、差事与展示板内部与设置一起存储，对外独立于家长设置合并。 */
export const memberOut = (m) => {
  const {
    islandStyle,
    islandStyleAt,
    wish,
    wishAt,
    readingModeAt,
    errands,
    errandsAt,
    showcase,
    showcaseAt,
    variantExposure,
    ...settings
  } = memberSettings(m);
  return {
    id: m.id,
    ...(m.nickname && { name: m.nickname }),
    avatar: m.avatar,
    createdAt: m.created_at,
    joinedAt: m.joined_at,
    editedAt: m.edited_at,
    // 编辑时间可能落在同一毫秒，跨端仲裁使用数据库的单调版本。
    memberVersion: m.updated_at,
    settings,
    ...(islandStyleAt !== undefined && { islandStyle, islandStyleAt }),
    ...(wishAt !== undefined && { wish, wishAt }),
    ...(readingModeAt !== undefined && { readingModeAt }),
    ...(errands !== undefined && { errands }),
    ...(errandsAt !== undefined && { errandsAt }),
    ...(showcase !== undefined && { showcase }),
    ...(showcaseAt !== undefined && { showcaseAt }),
    ...(variantExposure !== undefined && { variantExposure }),
    games: JSON.parse(m.games_json),
    badges: JSON.parse(m.badges_json),
    soundAt: m.sound_at,
    wearAt: m.wear_at,
  };
};

/**
 * @param {{ db: import('node:sqlite').DatabaseSync, now?: () => number, dataDir?: string,
 *   deletionJournal?: { path: string, id: string, replica?: string }, release?: string,
 *   writeDeletion?: Function, deletionResponseMs?: number,
 *   readDashboard?: Function, maxFamilies?: number, log?: Function, origins?: string[] }} opts
 */
export function createApp({
  db,
  now = Date.now,
  readDashboard,
  dataDir,
  deletionJournal,
  release,
  writeDeletion,
  deletionResponseMs = 8000,
  maxFamilies = 10000,
  log = console.log,
  /** 允许跨站调用家庭接口的网站（孩子端在 GitHub Pages 上，接口在另一台服务器） */
  origins = [],
}) {
  const lim = limiter(db, now);
  const pullState = db
    .prepare('SELECT cursor,generation FROM pull_watermark WHERE singleton=1')
    .get();
  let publishedPullCursor = pullState?.cursor ?? 0;
  const pullGeneration = pullState?.generation ?? BASE_PULL_GENERATION;
  let last = db
    .prepare(
      `SELECT max(
    coalesce((SELECT max(updated_at) FROM members), 0),
    coalesce((SELECT max(updated_at) FROM records), 0),
    coalesce((SELECT max(updated_at) FROM family_items), 0),
    coalesce((SELECT max(updated_at) FROM progress), 0),
    coalesce((SELECT max(updated_at) FROM key_stats), 0),
    coalesce((SELECT max(deleted_at) FROM deleted_members), 0)) AS ts`,
    )
    .get().ts;
  last = Math.max(last, publishedPullCursor);
  /** 单调递增的写入时间，供增量下载游标用 */
  const clock = () => (last = Math.max(now(), last + 1));

  const familyItems = familyItemStore(db, clock, now);
  const q = (sql) => db.prepare(sql);
  // SQL 聚合前沿用纯函数的通关口径（包括英文小考的反应时间门槛）。
  db.function(
    'lesson_gamification_pass',
    { deterministic: true },
    (refId, targetChars, firstTryCorrect, wpm, cpm, medianMs) =>
      Number(
        isGamificationPass({
          kind: 'lesson',
          refId,
          complete: true,
          targetChars,
          firstTryCorrect,
          wpm,
          cpm,
          medianMs,
        }),
      ),
  );
  const audit = (actorType, actorId, action, targetType, targetId, reason = null) =>
    q(
      'INSERT INTO audit (at, actor_type, actor_id, action, target_type, target_id, reason) VALUES (?,?,?,?,?,?,?)',
    ).run(now(), actorType, actorId ?? null, action, targetType ?? null, targetId ?? null, reason);
  /** 生产日志放在独立卷，进程内测试和未迁移的本地库沿用旧目录。 */
  const tomb = (entry) => {
    if (deletionJournal)
      appendTombstone(deletionJournal.path, entry, deletionJournal.id, deletionJournal.replica);
    else if (dataDir) appendTombstone(join(dataDir, 'tombstones.log'), entry);
  };
  const deletingFamilies = new Set();
  let deletionBusy = false;
  let deletionBlocked = false;

  /** 接受删除意图后冻结该家庭，保障已经核对的档案不会被之后的写入替换。 */
  function guardFamilyDeletion(familyId) {
    if (deletingFamilies.has(familyId)) fail(503, 'deletion pending');
  }

  // ---------- 会话 ----------
  function startSession(familyId, pinUntil = 0) {
    const token = newToken();
    q(
      'INSERT INTO logins (token_hash, family_id, created_at, expires_at, pin_until) VALUES (?,?,?,?,?)',
    ).run(sha256(token), familyId, now(), now() + SESSION_MS, pinUntil);
    return token;
  }
  /** 家庭会话用请求头里的令牌，不用 Cookie：孩子端和接口不同源，跨站 Cookie 在 Safari 上会被拦 */
  const bearer = (req) => /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];

  /** 取得家庭会话；没有 → 401；家庭已删除 → 410 */
  function familyAuth(req, { allowMustChange = false, allowDeleting = false } = {}) {
    const token = bearer(req);
    if (!token) fail(401, 'login required');
    const h = sha256(token);
    const login = q('SELECT * FROM logins WHERE token_hash = ?').get(h);
    if (!login || login.expires_at <= now()) fail(401, 'login required', { clear: true });
    const fam = q('SELECT * FROM families WHERE id = ?').get(login.family_id);
    if (!fam) {
      q('DELETE FROM logins WHERE token_hash = ?').run(h);
      fail(410, 'family deleted', { clear: true });
    }
    if (fam.status !== 'active') {
      q('DELETE FROM logins WHERE family_id = ?').run(fam.id);
      fail(401, 'disabled', { clear: true });
    }
    if (fam.must_change_pw && !allowMustChange) fail(403, 'must change password');
    // 同一浏览器另一个标签页换了家庭：旧页面带着旧家庭 id，拒绝，让它重新加载
    const want = req.headers['x-family-id'];
    if (want && want !== fam.id) fail(409, 'family changed');
    if (!allowDeleting) guardFamilyDeletion(fam.id);
    // 每次使用顺延 30 天
    q('UPDATE logins SET expires_at = ? WHERE token_hash = ?').run(now() + SESSION_MS, h);
    return { login, fam, tokenHash: h };
  }
  function needPin(ctx) {
    if (ctx.login.pin_until <= now()) fail(403, 'pin required');
  }
  /** 异步校验期间发生了交还、注销或重置，旧请求不得再授予家长权限。 */
  function checkPinEpoch(ctx) {
    guardFamilyDeletion(ctx.fam.id);
    if (!q('SELECT 1 FROM families WHERE id=?').get(ctx.fam.id))
      fail(410, 'family deleted', { clear: true });
    const current = q('SELECT pin_epoch FROM logins WHERE token_hash=?').get(ctx.tokenHash);
    if (current?.pin_epoch !== ctx.login.pin_epoch) fail(403, 'pin required');
  }
  /** 本家庭的成员；跨家庭或不存在一律 404 */
  function ownMember(ctx, id) {
    const m = q('SELECT * FROM members WHERE id = ? AND family_id = ?').get(String(id), ctx.fam.id);
    if (!m) fail(404, 'not found');
    return m;
  }

  // ---------- 限流包装 ----------
  async function guarded(scope, keys, limits, check) {
    const until = lim.lockedUntil(scope, keys);
    if (until) fail(429, 'locked', { lockedUntil: until });
    const ok = await check();
    if (ok) lim.reset(scope, keys);
    else {
      lim.fail(scope, keys, limits);
      const until2 = lim.lockedUntil(scope, keys);
      if (until2) fail(429, 'locked', { lockedUntil: until2 });
    }
    return ok;
  }

  // ---------- 删除 ----------
  function purgeMember(id) {
    for (const t of ['records', 'record_keys', 'progress', 'key_stats', 'family_items'])
      q(`DELETE FROM ${t} WHERE member_id = ?`).run(id);
    q('DELETE FROM members WHERE id = ?').run(id);
  }

  /** 日志同步最多进行一笔。等待 HTTP 回执超时不取消已经接受的删除意图。 */
  function commitDeletion(entry, apply) {
    if (!writeDeletion) {
      tomb(entry);
      return apply();
    }
    guardFamilyDeletion(entry.familyId);
    if (deletionBlocked) fail(503, 'deletion journal unavailable');
    if (deletionBusy) fail(503, 'deletion busy');
    deletionBusy = true;
    deletingFamilies.add(entry.familyId);
    let timer;
    const wait = new Promise((_, reject) => {
      timer = setTimeout(() => {
        log('deletion pending', entry.t, entry.familyId);
        reject(new HttpError(503, 'deletion pending'));
      }, deletionResponseMs);
    });
    const operation = (async () => {
      let journalCommitted = false;
      try {
        await writeDeletion(entry);
        journalCommitted = true;
        apply();
        deletingFamilies.delete(entry.familyId);
      } catch (error) {
        deletionBlocked = true;
        const uncertain = journalCommitted || error?.deletionMayHaveStarted;
        // 只要某份日志可能已经记录本次删除，就禁止修改待重放的家庭。
        if (!uncertain) deletingFamilies.delete(entry.familyId);
        log('deletion journal failed', entry.t, entry.familyId, error?.message);
        fail(503, uncertain ? 'deletion pending' : 'deletion journal unavailable');
      } finally {
        deletionBusy = false;
      }
    })();
    return Promise.race([operation, wait]).finally(() => clearTimeout(timer));
  }

  /** 写入墓碑并提交成员删除。 */
  function deleteMember(familyId, memberId, actor) {
    const at = clock();
    return commitDeletion({ t: 'member', familyId, memberId, at }, () =>
      tx(db, () => {
        purgeMember(memberId);
        q(
          'INSERT OR REPLACE INTO deleted_members (family_id, member_id, deleted_at) VALUES (?,?,?)',
        ).run(familyId, memberId, at);
        audit(actor.type, actor.id, 'member.delete', 'member', memberId);
      }),
    );
  }

  /** 写入墓碑并提交家庭删除。 */
  function deleteFamily(familyId, actor, reason = null) {
    const at = now();
    return commitDeletion({ t: 'family', familyId, at }, () =>
      tx(db, () => {
        for (const m of q('SELECT id FROM members WHERE family_id = ?').all(familyId))
          purgeMember(m.id);
        q('DELETE FROM deleted_members WHERE family_id = ?').run(familyId);
        q('DELETE FROM member_aliases WHERE family_id = ?').run(familyId);
        q('DELETE FROM families WHERE id = ?').run(familyId);
        q('INSERT OR REPLACE INTO deleted_families (family_id, deleted_at) VALUES (?,?)').run(
          familyId,
          at,
        );
        audit(actor.type, actor.id, 'family.delete', 'family', familyId, reason);
      }),
    );
  }

  // ---------- 记录写入 ----------
  const getProgress = q('SELECT data_json FROM progress WHERE member_id = ? AND lesson_id = ?');
  const memberProgress = q('SELECT lesson_id, data_json FROM progress WHERE member_id = ?');
  /** 旧版待回炉进度没有时间，从形成该进度的加练记录恢复。 */
  function rewardProgress(memberId) {
    return Object.fromEntries(
      memberProgress.all(memberId).map(({ lesson_id, data_json }) => {
        const data = JSON.parse(data_json);
        if (data.provisional && data.provisionalAt === undefined) {
          const row = q(`SELECT min(started_at+duration_ms) AS at FROM records
          WHERE member_id=? AND kind='drill' AND ref_id IN (?,?)
            AND complete=1 AND suspicious=0 AND coral=0`).get(
            memberId,
            lesson_id,
            `ime:${lesson_id}`,
          );
          if (row.at !== null) data.provisionalAt = row.at;
        }
        return [lesson_id, data];
      }),
    );
  }
  const putProgress = q(
    'INSERT OR REPLACE INTO progress (member_id, lesson_id, data_json, updated_at) VALUES (?,?,?,?)',
  );
  const getKey = q('SELECT stat_json FROM key_stats WHERE member_id = ? AND key = ?');
  const putKey = q(
    'INSERT OR REPLACE INTO key_stats (member_id, key, stat_json, updated_at) VALUES (?,?,?,?)',
  );
  const getRec = q(
    'SELECT ver, applied, complete, kind, ref_id, coral, suspicious FROM records WHERE member_id = ? AND client_id = ?',
  );

  /** 写一条已校验的记录（upsert，只接受更高版本）；返回 'accepted' | 'stale' */
  function storeRecord(familyId, memberId, c) {
    const cur = getRec.get(memberId, c.rec.clientId);
    // 已经结算过的记录不再接受未完成的版本
    const r = c.rec;
    if (
      cur &&
      (cur.ver >= r.ver ||
        (cur.complete && !r.complete) ||
        cur.kind !== r.kind ||
        cur.ref_id !== r.refId ||
        !!cur.coral !== !!r.coral)
    )
      return 'stale';
    const t = clock();
    // 可疑记录不更新 progress / keyStats
    const willApply = !cur?.applied && r.complete && !c.suspicious;
    q(
      `INSERT INTO records (member_id, client_id, family_id, ver, kind, ref_id, started_at, duration_ms,
        complete, target_chars, first_try_correct, extra_errors, accuracy, cpm, wpm, median_ms, max_combo,
        suspicious, applied, legacy_key, received_at, updated_at, postcard_json, score, bounty_json, coral, coral_correct, challenge_json, score_ver, posture_json, payload_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(member_id, client_id) DO UPDATE SET ver=excluded.ver, started_at=excluded.started_at,
        duration_ms=excluded.duration_ms, complete=excluded.complete, target_chars=excluded.target_chars,
        first_try_correct=excluded.first_try_correct, extra_errors=excluded.extra_errors,
        accuracy=excluded.accuracy, cpm=excluded.cpm, wpm=excluded.wpm, median_ms=excluded.median_ms,
        max_combo=excluded.max_combo, suspicious=excluded.suspicious, postcard_json=excluded.postcard_json,
        score=excluded.score, bounty_json=excluded.bounty_json, coral_correct=excluded.coral_correct,
        challenge_json=excluded.challenge_json, score_ver=excluded.score_ver,
        posture_json=excluded.posture_json, payload_json=excluded.payload_json, applied=max(records.applied, excluded.applied), updated_at=excluded.updated_at`,
    ).run(
      memberId,
      r.clientId,
      familyId,
      r.ver,
      r.kind,
      r.refId,
      r.startedAt,
      r.durationMs,
      r.complete ? 1 : 0,
      r.targetChars,
      r.firstTryCorrect,
      r.extraErrors,
      r.accuracy,
      r.cpm,
      r.wpm,
      r.medianMs,
      r.maxCombo,
      c.suspicious ? 1 : 0,
      willApply ? 1 : 0,
      null,
      t,
      t,
      r.postcard ? JSON.stringify(r.postcard) : null,
      r.score,
      r.bounty
        ? JSON.stringify({ bounty: r.bounty, bountySeed: r.bountySeed, bountyWeak: r.bountyWeak })
        : null,
      r.coral ? 1 : 0,
      c.coralAnswers ?? 0,
      r.challengeSeed !== undefined
        ? JSON.stringify({
            challengeSeed: r.challengeSeed,
            challengeWeak: r.challengeWeak,
            challengeWeakHand: r.challengeWeakHand,
          })
        : null,
      r.scoreVer ?? null,
      r.posture ? JSON.stringify(r.posture) : null,
      r.activity
        ? JSON.stringify({
            activity: r.activity,
            activityPassed: r.activityPassed,
            activityRewardVer: r.activityRewardVer,
          })
        : r.rain
          ? JSON.stringify({
              rain: r.rain,
              rainLevel: r.rainLevel,
              rainCorrectChars: r.rainCorrectChars,
            })
          : r.postcardVerified ||
              r.unhintedKeys !== undefined ||
              r.alwaysHint !== undefined ||
              r.sessionConfusions !== undefined
            ? JSON.stringify({
                ...(r.postcardVerified && { postcardVerified: true }),
                ...(r.unhintedKeys !== undefined && { unhintedKeys: r.unhintedKeys }),
                ...(r.alwaysHint !== undefined && { alwaysHint: r.alwaysHint }),
                ...(r.sessionConfusions !== undefined && {
                  sessionConfusions: r.sessionConfusions,
                }),
              })
            : null,
    );
    q('DELETE FROM record_intervals WHERE member_id=? AND client_id=?').run(memberId, r.clientId);
    for (const [start, end] of c.intervals ?? [])
      q('INSERT INTO record_intervals VALUES (?,?,?,?)').run(memberId, r.clientId, start, end);
    // obs 用来算分和 keyStats，不落库。
    q('INSERT OR REPLACE INTO record_keys (member_id, client_id, per_key_json) VALUES (?,?,?)').run(
      memberId,
      r.clientId,
      JSON.stringify(c.perKey),
    );
    if (willApply) {
      const out = applyRecord(
        r,
        c.obs,
        (lid) => {
          const row = getProgress.get(memberId, lid);
          return row ? JSON.parse(row.data_json) : undefined;
        },
        (k) => {
          const row = getKey.get(memberId, k);
          return row ? JSON.parse(row.stat_json) : undefined;
        },
        now(),
      );
      if (out.lesson) putProgress.run(memberId, out.lesson[0], JSON.stringify(out.lesson[1]), t);
      for (const [k, s] of Object.entries(out.keyStats ?? {}))
        putKey.run(memberId, k, JSON.stringify(s), t);
    }
    return 'accepted';
  }

  /** 新玩法按实际交集判定，旧课程保留开页时间的容差。 */
  function overlaps(memberId, { rec: r, intervals }) {
    const strict = !!intervals || r.kind === 'activity' || r.kind === 'game';
    // 旧邮局的开始时间为投递时回推，无法恢复其中的分段时间。
    const spans =
      intervals ?? (r.refId === POSTCARD ? [] : [[r.startedAt, r.startedAt + r.durationMs]]);
    return spans.some(([start, end]) => {
      if (start >= end) return false;
      const tolerance = Math.min(1000, (end - start) / 10);
      return (
        q(
          `SELECT 1 FROM record_intervals i JOIN records r USING (member_id, client_id)
         WHERE i.member_id=? AND i.client_id!=? AND r.suspicious=0
           AND i.start>=? AND i.start<? AND i.end>?
           AND min(i.end, ?) - max(i.start, ?) > min(?, (i.end-i.start)/10.0)
         LIMIT 1`,
        ).get(memberId, r.clientId, start - MAX_DURATION_MS, end, start, end, start, tolerance) ||
        q(
          `SELECT 1 FROM records r WHERE member_id=? AND client_id!=? AND suspicious=0
          AND legacy_key IS NULL AND ref_id!=? AND started_at>=? AND started_at<?
          AND NOT EXISTS (SELECT 1 FROM record_intervals i
            WHERE i.member_id=r.member_id AND i.client_id=r.client_id)
          AND min(started_at+duration_ms, ?) - max(started_at, ?) >
            CASE WHEN ? OR kind IN ('activity', 'game')
              THEN min(?, duration_ms/10.0) ELSE ? END
         LIMIT 1`,
        ).get(
          memberId,
          r.clientId,
          POSTCARD,
          start - MAX_DURATION_MS,
          end,
          end,
          start,
          +strict,
          tolerance,
          OVERLAP_SLACK,
        )
      );
    });
  }

  /** 按玩法一次查历史，同一条记录只重建一次可补传的收藏。 */
  function verifyCollections(m, entries, badges) {
    const groups = new Map();
    let remaining = MAX_COLLECTION_CANDIDATES;
    for (const [key] of entries) {
      if (Object.hasOwn(badges, key) || key.length > 100) continue;
      const [namespace, id, extra] = key.split(':');
      const collection = COLLECTIONS.get(namespace);
      if (
        !collection ||
        extra !== undefined ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(id ?? '') ||
        collection.rule.accepts?.(id) === false
      )
        continue;
      if (remaining-- <= 0) break;
      const candidates = groups.get(collection.activity) ?? [];
      candidates.push({ key, id, rule: collection.rule });
      groups.set(collection.activity, candidates);
    }
    const verified = new Set();
    for (const [activity, candidates] of groups) {
      const pending = new Set(candidates.filter(({ rule }) => rule.earn).map(({ key }) => key));
      if (pending.size) {
        const rows = q(`SELECT payload_json, score, target_chars FROM records
          WHERE member_id=? AND kind='activity' AND ref_id=? AND complete=1 AND suspicious=0
            AND payload_json IS NOT NULL`).iterate(m.id, activity.id);
        for (const row of rows) {
          const { activity: evidence, activityPassed } = JSON.parse(row.payload_json);
          if (!evidence) continue;
          for (const key of activityBadges(activity, evidence, {
            score: row.score ?? 0,
            chars: row.target_chars,
            passed: activityPassed,
          })) {
            if (pending.delete(key)) verified.add(key);
          }
          if (!pending.size) break;
        }
      }
      const items = new Map();
      const records = new Map();
      for (const { key, id, rule } of candidates) {
        if (
          !verified.has(key) &&
          rule.verifyFamily?.(id, {
            memberId: m.id,
            now: now(),
            records: (from, to) => {
              const key = `${from}:${to}`;
              if (!records.has(key))
                records.set(
                  key,
                  q(`SELECT * FROM records
                WHERE family_id=? AND started_at>=? AND started_at<? AND complete=1 AND suspicious=0`)
                    .all(m.family_id, from, to)
                    .map(recordOut),
                );
              return records.get(key);
            },
            items: (type) => {
              if (!items.has(type)) items.set(type, familyItems.list(m.family_id, type));
              return items.get(type);
            },
          })
        )
          verified.add(key);
      }
    }
    return verified;
  }

  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
  const ERRAND_ID_RE = /^[a-z0-9_-]{1,64}$/i;

  function isShowcasableKey(key, badges) {
    if (typeof key !== 'string' || !key || key.length > 100) return false;
    if (key.startsWith('own:') || key.startsWith('coral:')) return false;
    if (!Object.hasOwn(badges, key)) return false;
    if (medalIds.has(key)) return true;
    const sep = key.indexOf(':');
    if (sep <= 0) return false;
    const ns = key.slice(0, sep);
    const id = key.slice(sep + 1);
    const col = COLLECTIONS.get(ns);
    return !!col && !id.includes(':') && (col.rule.accepts?.(id) ?? true);
  }

  function sanitizeErrandsDone(raw, serverNow) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [k, t] of Object.entries(raw)) {
      if (Object.keys(out).length >= 64) break;
      if (
        FORBIDDEN_KEYS.has(k) ||
        !ERRAND_ID_RE.test(k) ||
        typeof t !== 'number' ||
        !Number.isFinite(t) ||
        t < 0 ||
        t > serverNow + 300000
      )
        continue;
      out[k] = t;
    }
    return out;
  }

  function sanitizeDismissedDay(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [k, day] of Object.entries(raw)) {
      if (Object.keys(out).length >= 64) break;
      if (
        FORBIDDEN_KEYS.has(k) ||
        typeof k !== 'string' ||
        !k ||
        k.length > 64 ||
        typeof day !== 'string' ||
        !YMD_RE.test(day)
      )
        continue;
      out[k] = day;
    }
    return out;
  }

  function sanitizeVariantExposure(raw, serverNow) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (Object.keys(out).length >= 200) break;
      if (
        FORBIDDEN_KEYS.has(k) ||
        typeof k !== 'string' ||
        !k ||
        k.length > 128 ||
        !v ||
        typeof v !== 'object' ||
        Array.isArray(v)
      )
        continue;
      const concept =
        typeof v.concept === 'string' && v.concept.length <= 64 ? v.concept : undefined;
      const firstSeenAt =
        typeof v.firstSeenAt === 'number' &&
        Number.isFinite(v.firstSeenAt) &&
        v.firstSeenAt >= 0 &&
        v.firstSeenAt <= serverNow + 300000
          ? v.firstSeenAt
          : undefined;
      out[k] = {
        ...(concept !== undefined && { concept }),
        ...(firstSeenAt !== undefined && { firstSeenAt }),
        ...(v.hintExposed === true && { hintExposed: true }),
        ...(v.answerExposed === true && { answerExposed: true }),
        ...(v.guidedDone === true && { guidedDone: true }),
        ...(typeof v.firstPredictionCorrect === 'boolean' && {
          firstPredictionCorrect: v.firstPredictionCorrect,
        }),
      };
    }
    return out;
  }

  /** 海岛勋章只读取活动和邮局证据，普通正课、加练和游戏从不参与。 */
  function islandBadgeRecords(memberId) {
    return q(`SELECT * FROM records WHERE member_id=? AND complete=1 AND suspicious=0 AND kind='activity'
      UNION ALL
      SELECT * FROM records WHERE member_id=? AND complete=1 AND suspicious=0 AND kind!='activity'
        AND (ref_id='${POSTCARD}' OR postcard_json IS NOT NULL)
      ORDER BY started_at, client_id`)
      .all(memberId, memberId)
      .map(recordOut);
  }

  /** 可复用批内已加载的证据，避免每写一局都从 SQLite 重新转换全史。 */
  function serverIslandBadges(familyId, memberId, overrideExposure, memberRecords) {
    const routebooks = familyItems.list(familyId, 'routebook');
    let variantExposure = overrideExposure;
    if (variantExposure === undefined) {
      const mRow = q('SELECT settings_json FROM members WHERE id=?').get(memberId);
      if (mRow) variantExposure = JSON.parse(mRow.settings_json).variantExposure;
    }
    return new Set(
      evaluateIslandBadges({
        memberId,
        sessions: memberRecords ?? islandBadgeRecords(memberId),
        familyItems: routebooks,
        variantExposure,
      }),
    );
  }

  /** 每个获得时点仍按本次写入顺序评估，保留原有首次授章时间。 */
  function awardIslandBadgesForMember(familyId, memberId, earnedAt, memberRecords) {
    const earned = serverIslandBadges(familyId, memberId, undefined, memberRecords);
    if (!earned.size) return;
    const current = q('SELECT badges_json FROM members WHERE id=?').get(memberId);
    if (!current) return;
    const badges = JSON.parse(current.badges_json);
    let changed = false;
    for (const id of earned) {
      if (!Object.hasOwn(badges, id)) {
        badges[id] = earnedAt;
        changed = true;
      }
    }
    if (changed) {
      q('UPDATE members SET badges_json=?, updated_at=? WHERE id=?').run(
        JSON.stringify(badges),
        clock(),
        memberId,
      );
    }
  }

  /** 季节货按购买时点、成员加入时间和当时的解锁进度核验。 */
  function isShopAvailableFor(m, item, at, serverNow) {
    return (
      shopItemAvailable(item, Math.min(at, serverNow)) &&
      (!('season' in item) ||
        (at <= serverNow &&
          at >= serverNow - 3 * DAY &&
          at >= m.created_at &&
          rewardProgress(m.id)['3-6']?.firstPassedAt <= at))
    );
  }

  /** 按提交时点核价，未通过校验的搭配不新增任何拥有记录。 */
  function buyFitting(m, entries, badges, spend, serverNow) {
    if (entries.some(([, at]) => at > serverNow + 300000))
      return { status: 'invalid-order', spent: 0 };
    const themes = entries.filter(([key]) => themeBadge.has(key) && !Object.hasOwn(badges, key));
    // 核价时也考虑同笔订单中的套装，套装自带单件无需额外扣币。
    const withThemes = { ...badges };
    for (const [key, at] of themes) withThemes[key] = at;
    const accessories = entries.filter(
      ([key]) => shopBadge.has(key) && !ownsShopItem(key.slice(4), withThemes),
    );
    if (accessories.some(([key, at]) => !isShopAvailableFor(m, shopBadge.get(key), at, serverNow)))
      return { status: 'item-unavailable', spent: 0 };
    const price =
      themes.reduce((sum, [key]) => sum + themeBadge.get(key).price, 0) +
      accessories.reduce((sum, [key]) => sum + shopBadge.get(key).price, 0);
    if (price && !spend(price)) return { status: 'insufficient-balance', spent: 0 };
    for (const [key, at] of [...themes, ...accessories]) badges[key] = at;
    return { status: 'accepted', spent: price };
  }

  /** 新版整单重复提交时返回原持久回执。 */
  function settleFitting(m, order, badges, spend, serverNow) {
    const requestJson = JSON.stringify(order);
    const before = q(
      'SELECT request_json, status, spent FROM fitting_orders WHERE member_id=? AND id=?',
    ).get(m.id, order.id);
    if (before)
      return before.request_json === requestJson
        ? { id: order.id, status: before.status, spent: before.spent }
        : { id: order.id, status: 'invalid-order', spent: 0 };
    const { status, spent } = buyFitting(
      m,
      order.items.map((id) => [`own:${id}`, order.at]),
      badges,
      spend,
      serverNow,
    );
    q(
      'INSERT INTO fitting_orders (member_id, id, request_json, status, spent) VALUES (?,?,?,?,?)',
    ).run(m.id, order.id, requestJson, status, spent);
    return { id: order.id, status, spent };
  }

  /** 合并成员进度和偏好，衣橱商品和试衣间主题共用该成员的贝壳币。 */
  function mergeMemberState(m, s, memberRecords) {
    const serverNow = now();
    const games = JSON.parse(m.games_json);
    if (s.games && typeof s.games === 'object')
      for (const [k, g] of Object.entries(s.games)) {
        if (!GAME_IDS.has(k) || !Number.isInteger(g?.score) || !Number.isInteger(g?.level))
          continue;
        if (g.score < 0 || g.score > 100000 || g.level < 0 || g.level > 1000) continue;
        const cur = games[k];
        games[k] = {
          level: Math.max(g.level, cur?.level ?? 0),
          score: Math.max(g.score, cur?.score ?? 0),
        };
      }
    const settings = memberSettings(m);
    const previousExposure = settings.variantExposure;
    if (
      s.variantExposure !== undefined &&
      typeof s.variantExposure === 'object' &&
      s.variantExposure !== null
    ) {
      const incomingExp = sanitizeVariantExposure(s.variantExposure, serverNow);
      const mergedExp = mergeVariantExposureMaps(settings.variantExposure, incomingExp);
      if (Object.keys(mergedExp).length > 0) settings.variantExposure = mergedExp;
    }
    const badges = JSON.parse(m.badges_json);
    const fitting = readFittingOrders(s.fittingOrders);
    const explicit = new Set(fitting.flatMap((order) => order.items.map((id) => `own:${id}`)));
    const entries =
      s.badges && typeof s.badges === 'object'
        ? Object.entries(s.badges)
            .filter(
              ([key, t]) =>
                !explicit.has(key) &&
                Number.isInteger(t) &&
                t >= 0 &&
                (t <= serverNow + 300000 || shopBadge.has(key) || themeBadge.has(key)),
            )
            .sort(([a, at], [b, bt]) => at - bt || a.localeCompare(b))
        : [];
    // 新岛徽、活动收藏补发或变式曝光变化才需要重新核验活动历史。
    const verifiedIsland =
      JSON.stringify(settings.variantExposure) !== JSON.stringify(previousExposure) ||
      entries.some(
        ([key]) =>
          !Object.hasOwn(badges, key) &&
          (ISLAND_BADGE_SET.has(key) || COLLECTIONS.has(key.split(':')[0])),
      )
        ? serverIslandBadges(m.family_id, m.id, settings.variantExposure, memberRecords)
        : new Set();
    const receipts = [];
    let rejectedWear = false;
    let rejectedStyle = false;
    if (entries.length || fitting.length) {
      const verifiedCollections = verifyCollections(m, entries, badges);
      const legacyOrders = legacyFittingGroups(entries, badges, s);
      const settled = new Set();
      let balance;
      /** 在本次同步事务内从已核实的练习和已购标记计算一次余额，拒购不扣费。 */
      const spend = (price) => {
        balance ??= coinsFor(
          q('SELECT * FROM records WHERE member_id=? AND complete=1 AND suspicious=0')
            .all(m.id)
            .map(recordOut),
          m.id,
          badges,
        );
        if (balance < price) return false;
        balance -= price;
        return true;
      };
      // 新订单和原有协议的拥有记录共用同一余额，并按提交的购买时间处理。
      const settleThrough = (at) => {
        while (fitting.length && fitting[0].at <= at) {
          const order = fitting.shift();
          const receipt = settleFitting(m, order, badges, spend, serverNow);
          receipts.push(receipt);
          if (receipt.status !== 'accepted') {
            rejectedWear ||= order.wearAt !== undefined && order.wearAt === s.wearAt;
            rejectedStyle ||=
              order.islandStyleAt !== undefined && order.islandStyleAt === s.islandStyleAt;
          }
        }
      };
      for (const [k, t] of entries) {
        settleThrough(t);
        const legacy = legacyOrders.get(k);
        if (legacy) {
          if (!settled.has(legacy)) {
            settled.add(legacy);
            const receipt = buyFitting(m, legacy, badges, spend, serverNow);
            if (
              receipt.status !== 'accepted' &&
              legacy.some(([key]) => themeBadge.has(key)) &&
              legacy.some(([key]) => shopBadge.has(key))
            ) {
              // 混合失败时也保留原搭配。旧端会依据未增加的拥有标记识别失败。
              rejectedWear ||= legacy.some(([key]) =>
                Object.values(s.wear ?? {}).includes(key.slice(4)),
              );
              rejectedStyle ||= legacy.some(([key]) =>
                themeSlots.some((slot) => `own:theme-${s.islandStyle?.[slot]}` === key),
              );
            }
          }
          continue;
        }
        if (t > serverNow + 300000) continue;
        const keycap = keycapPurchaseItem(k);
        if (keycap) {
          if (!Object.hasOwn(badges, k) && spend(keycap.price)) badges[k] = t;
          continue;
        }
        if (themeBadge.has(k)) continue;
        if (ISLAND_BADGE_SET.has(k)) {
          if (Object.hasOwn(badges, k)) {
            badges[k] = Math.min(t, badges[k]);
          } else if (verifiedIsland.has(k)) {
            badges[k] = t;
          }
          continue;
        }
        const item = shopBadge.get(k);
        const lessonId = coralBadge.get(k);
        if (!medalIds.has(k) && !item && !lessonId) {
          // 已发放收藏保留原时间；首次补发必须有服务端凭证。
          if (Object.hasOwn(badges, k) || !verifiedCollections.has(k)) continue;
        }
        if (Object.hasOwn(badges, k)) {
          badges[k] = Math.min(t, badges[k]);
          continue;
        }
        if (lessonId) {
          const evidence = q(
            'SELECT * FROM records WHERE member_id=? AND ref_id=? AND complete=1 AND suspicious=0',
          ).all(m.id, lessonId);
          if (
            !evidence.some((r) => isGamificationPass(recordOut(r))) ||
            !evidence.some(
              (r) => r.kind === 'drill' && r.coral === 1 && r.coral_correct >= CORAL_PASS,
            )
          )
            continue;
        }
        badges[k] = t;
      }
      settleThrough(Infinity);
    }
    for (const id of verifiedIsland) {
      if (!Object.hasOwn(badges, id)) badges[id] = serverNow;
    }
    // 音效开关孩子自己改，单独一个时间戳，不和家长设置互相覆盖
    let soundAt = m.sound_at;
    if (typeof s.sound === 'boolean' && Number.isInteger(s.soundAt) && s.soundAt > m.sound_at) {
      settings.sound = s.sound;
      soundAt = Math.min(s.soundAt, serverNow);
    }
    // 连同拥有标记上传，穿戴和家长设置分别合并。
    let wearAt = Math.min(m.wear_at, serverNow);
    const incomingWearAt = Number.isInteger(s.wearAt) ? Math.min(s.wearAt, serverNow) : 0;
    if (!rejectedWear && incomingWearAt > wearAt) {
      const wear = checkWear(s.wear);
      if (wear && hasWearItems(wear, badges)) {
        settings.wear = wear;
        wearAt = incomingWearAt;
      }
    }
    if (s.individualKeycaps !== undefined) {
      const keycaps = settings.individualKeycaps ?? {};
      for (const [code, state] of Object.entries(normalizeKeycaps(s.individualKeycaps))) {
        if (state.at <= (keycaps[code]?.at ?? 0) || state.at > serverNow + 300000) continue;
        if (state.design && !Object.hasOwn(badges, keycapBadge(code, state.design))) continue;
        keycaps[code] = state;
      }
      if (Object.keys(keycaps).length) settings.individualKeycaps = keycaps;
    }
    // 只按本次结算后的拥有标记换装。老搭配沿用原部位，切走后再选也需要购买。
    if (!rejectedStyle && Number.isSafeInteger(s.islandStyleAt) && isIslandStyle(s.islandStyle)) {
      const incoming = Math.min(s.islandStyleAt, serverNow);
      if (
        incoming > (settings.islandStyleAt ?? 0) &&
        !missingThemes(s.islandStyle, badges, settings.islandStyle).length
      ) {
        settings.islandStyle = s.islandStyle;
        settings.islandStyleAt = incoming;
      }
    }
    if (
      (s.readingMode === 'visual' || s.readingMode === 'short') &&
      Number.isInteger(s.readingModeAt)
    ) {
      const incomingReadingModeAt = Math.min(s.readingModeAt, serverNow);
      if (incomingReadingModeAt > (settings.readingModeAt ?? 0)) {
        settings.readingMode = s.readingMode;
        settings.readingModeAt = incomingReadingModeAt;
      }
    }
    if (
      Number.isInteger(s.wishAt) &&
      Math.min(s.wishAt, serverNow) > (settings.wishAt ?? 0) &&
      (s.wish === null || shopBadge.has(`own:${s.wish}`))
    ) {
      settings.wish = s.wish;
      settings.wishAt = Math.min(s.wishAt, serverNow);
    }
    if (
      (s.errands !== undefined && typeof s.errands === 'object' && s.errands !== null) ||
      Number.isInteger(s.errandsAt)
    ) {
      const incomingErrandsAt =
        Number.isInteger(s.errandsAt) && s.errandsAt >= 0 ? Math.min(s.errandsAt, serverNow) : 0;
      const prevDone = sanitizeErrandsDone(settings.errands?.done, serverNow);
      const nextDone = sanitizeErrandsDone(s.errands?.done, serverNow);
      const mergedDone = { ...prevDone };
      for (const [k, t] of Object.entries(nextDone)) {
        if (Object.keys(mergedDone).length >= 64 && !Object.hasOwn(mergedDone, k)) break;
        mergedDone[k] = Object.hasOwn(mergedDone, k) ? Math.min(mergedDone[k], t) : t;
      }
      const prevDismissed = sanitizeDismissedDay(settings.errands?.dismissedDay);
      const incomingDismissed = sanitizeDismissedDay(s.errands?.dismissedDay);
      const mergedDismissed =
        incomingErrandsAt > (settings.errandsAt ?? 0) ? incomingDismissed : prevDismissed;
      const mergedErrands = {
        ...(Object.keys(mergedDone).length > 0 && { done: mergedDone }),
        ...(Object.keys(mergedDismissed).length > 0 && { dismissedDay: mergedDismissed }),
      };
      if (Object.keys(mergedErrands).length > 0) settings.errands = mergedErrands;
      else delete settings.errands;
      if (settings.errandsAt !== undefined || Number.isInteger(s.errandsAt)) {
        settings.errandsAt = Math.max(settings.errandsAt ?? 0, incomingErrandsAt);
      }
    }
    if (
      Array.isArray(s.showcase) &&
      s.showcase.length <= SHOWCASE_LIMIT &&
      Number.isInteger(s.showcaseAt)
    ) {
      const incomingShowcaseAt = Math.min(s.showcaseAt, serverNow);
      if (incomingShowcaseAt > (settings.showcaseAt ?? 0)) {
        const cleanShowcase = [...new Set(s.showcase)];
        if (
          cleanShowcase.length === s.showcase.length &&
          cleanShowcase.every((id) => isShowcasableKey(id, badges))
        ) {
          settings.showcase = cleanShowcase;
          settings.showcaseAt = incomingShowcaseAt;
        }
      }
    }
    const gj = JSON.stringify(games);
    const bj = JSON.stringify(badges);
    const sj = JSON.stringify(settings);
    let memberVersion = m.updated_at;
    if (
      gj !== m.games_json ||
      bj !== m.badges_json ||
      sj !== m.settings_json ||
      soundAt !== m.sound_at ||
      wearAt !== m.wear_at
    ) {
      memberVersion = clock();
      q(
        'UPDATE members SET games_json=?, badges_json=?, settings_json=?, sound_at=?, wear_at=?, updated_at=? WHERE id=?',
      ).run(gj, bj, sj, soundAt, wearAt, memberVersion, m.id);
    }
    return {
      id: m.id,
      memberVersion,
      ...(s.fittingOrders !== undefined && { fittingOrders: receipts }),
      badges,
      settings: {
        wear: settings.wear,
        ...((settings.individualKeycaps !== undefined || s.individualKeycaps !== undefined) && {
          individualKeycaps: settings.individualKeycaps ?? {},
        }),
        ...(settings.readingMode !== undefined && { readingMode: settings.readingMode }),
      },
      wearAt,
      // 首次换装被拒时明确回执默认值，区别于尚不支持主题的旧服务，不改原档案。
      ...((settings.islandStyleAt !== undefined || s.islandStyle !== undefined) && {
        islandStyle: settings.islandStyle ?? {},
        islandStyleAt: settings.islandStyleAt ?? 0,
      }),
      ...(settings.wishAt !== undefined && { wish: settings.wish, wishAt: settings.wishAt }),
      ...(settings.readingModeAt !== undefined && { readingModeAt: settings.readingModeAt }),
      ...(settings.errands !== undefined && { errands: settings.errands }),
      ...(settings.errandsAt !== undefined && { errandsAt: settings.errandsAt }),
      ...(settings.showcase !== undefined && { showcase: settings.showcase }),
      ...(settings.showcaseAt !== undefined && { showcaseAt: settings.showcaseAt }),
      ...(settings.variantExposure !== undefined && { variantExposure: settings.variantExposure }),
    };
  }

  // ---------- 路由 ----------
  const routes = [];
  const route = (method, pattern, fn) =>
    routes.push({
      method,
      re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
      fn,
    });

  route('POST', '/api/auth/register', async ({ body, ip }) => {
    const name = String(body.familyName ?? '').trim();
    const account = normAccount(body.account);
    if (!str(name, 1, 30) || !ACCOUNT_RE.test(account) || !okPassword(body.password))
      fail(400, 'bad input');
    if (q('SELECT COUNT(*) n FROM families').get().n >= maxFamilies) fail(507, 'server full');
    if (q('SELECT 1 FROM families WHERE account = ?').get(account)) fail(409, 'account taken');
    if (!lim.take('reg', ip, 5, DAY)) fail(429, 'too many registrations');
    const recovery = newCode();
    const [pw, rec] = await Promise.all([
      hashSecret(body.password),
      hashSecret(normCode(recovery)),
    ]);
    const id = randomUUID();
    const t = now();
    try {
      q(
        'INSERT INTO families (id, name, account, pw_hash, recovery_hash, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
      ).run(id, name, account, pw, rec, t, t);
    } catch {
      fail(409, 'account taken');
    }
    return {
      status: 201,
      body: { family: { id, name, account }, recoveryCode: recovery, token: startSession(id) },
    };
  });

  async function checkPassword(account, password, ip) {
    let fam;
    const ok = await guarded(
      'login',
      [`a:${account}`, `ip:${ip}|${account}`],
      LIMITS.family,
      async () => {
        fam = q('SELECT * FROM families WHERE account = ?').get(account);
        let good = await verifySecret(String(password ?? ''), fam?.pw_hash);
        if (good && fam.temp_until !== null && fam.temp_until <= now()) good = false;
        return good;
      },
    );
    return ok ? fam : null;
  }

  route('POST', '/api/auth/login', async ({ body, ip }) => {
    const account = normAccount(body.account);
    const fam = await checkPassword(account, body.password, ip);
    if (!fam) fail(401, 'wrong account or password');
    guardFamilyDeletion(fam.id);
    const latest = q('SELECT status,pw_hash FROM families WHERE id=?').get(fam.id);
    if (!latest || latest.pw_hash !== fam.pw_hash) fail(401, 'wrong account or password');
    if (latest.status !== 'active') fail(403, 'disabled');
    // 临时密码只能用一次：登录后立刻作废（必须马上改密码）
    if (fam.temp_until !== null) q('UPDATE families SET temp_until = 0 WHERE id = ?').run(fam.id);
    return {
      body: {
        family: { id: fam.id, name: fam.name, account: fam.account },
        mustChangePassword: !!fam.must_change_pw,
        token: startSession(fam.id),
      },
    };
  });

  route('POST', '/api/auth/logout', ({ req }) => {
    const token = bearer(req);
    if (token) q('DELETE FROM logins WHERE token_hash = ?').run(sha256(token));
    return { status: 204 };
  });

  route('GET', '/api/me', ({ req }) => {
    const { fam, login } = familyAuth(req, { allowMustChange: true });
    return {
      body: {
        family: { id: fam.id, name: fam.name, account: fam.account },
        mustChangePassword: !!fam.must_change_pw,
        pinSet: !!fam.pin_hash,
        pinUntil: login.pin_until > now() ? login.pin_until : 0,
      },
    };
  });

  route('POST', '/api/auth/password', async ({ req, body }) => {
    const ctx = familyAuth(req, { allowMustChange: true });
    if (!okPassword(body.new)) fail(400, 'bad input');
    const ok = await guarded('login', [`a:${ctx.fam.account}`], LIMITS.family, () =>
      verifySecret(String(body.old ?? ''), ctx.fam.pw_hash),
    );
    if (!ok) fail(403, 'wrong password');
    const h = await hashSecret(body.new);
    checkPinEpoch(ctx);
    tx(db, () => {
      q(
        'UPDATE families SET pw_hash=?, must_change_pw=0, temp_until=NULL, updated_at=? WHERE id=?',
      ).run(h, now(), ctx.fam.id);
      q('DELETE FROM logins WHERE family_id = ?').run(ctx.fam.id);
    });
    return { body: { token: startSession(ctx.fam.id, ctx.login.pin_until) } };
  });

  route('POST', '/api/auth/recover', async ({ body, ip }) => {
    const account = normAccount(body.account);
    if (!okPassword(body.newPassword)) fail(400, 'bad input');
    let fam;
    const ok = await guarded(
      'recover',
      [`a:${account}`, `ip:${ip}|${account}`],
      LIMITS.family,
      async () => {
        fam = q('SELECT * FROM families WHERE account = ?').get(account);
        return verifySecret(normCode(body.recoveryCode), fam?.recovery_hash);
      },
    );
    if (!ok) fail(401, 'wrong account or code');
    const recovery = newCode();
    const [pw, rec] = await Promise.all([
      hashSecret(body.newPassword),
      hashSecret(normCode(recovery)),
    ]);
    guardFamilyDeletion(fam.id);
    if (
      q('SELECT recovery_hash FROM families WHERE id=?').get(fam.id)?.recovery_hash !==
      fam.recovery_hash
    )
      fail(401, 'wrong account or code');
    tx(db, () => {
      q(
        'UPDATE families SET pw_hash=?, recovery_hash=?, must_change_pw=0, temp_until=NULL, updated_at=? WHERE id=?',
      ).run(pw, rec, now(), fam.id);
      q('DELETE FROM logins WHERE family_id = ?').run(fam.id);
      audit('family', fam.id, 'family.recover', 'family', fam.id);
    });
    return { body: { recoveryCode: recovery } };
  });

  route('POST', '/api/recovery-code', async ({ req }) => {
    const ctx = familyAuth(req);
    needPin(ctx);
    const recovery = newCode();
    const hash = await hashSecret(normCode(recovery));
    checkPinEpoch(ctx);
    needPin(ctx);
    q('UPDATE families SET recovery_hash=?, updated_at=? WHERE id=?').run(hash, now(), ctx.fam.id);
    return { body: { recoveryCode: recovery } };
  });

  // 设置或重置 PIN 都要登录密码（防止孩子在长期会话上抢先设 PIN）
  route('PUT', '/api/pin', async ({ req, body, ip }) => {
    const ctx = familyAuth(req);
    if (!PIN_RE.test(String(body.pin ?? ''))) fail(400, 'bad pin');
    {
      const ok = await guarded(
        'login',
        [`a:${ctx.fam.account}`, `ip:${ip}|${ctx.fam.account}`],
        LIMITS.family,
        () => verifySecret(String(body.password ?? ''), ctx.fam.pw_hash),
      );
      if (!ok) fail(403, 'wrong password');
    }
    const hash = await hashSecret(body.pin);
    const until = now() + PIN_MS;
    tx(db, () => {
      checkPinEpoch(ctx);
      q('UPDATE families SET pin_hash=?, updated_at=? WHERE id=?').run(hash, now(), ctx.fam.id);
      q('UPDATE logins SET pin_until=0, pin_epoch=pin_epoch+1 WHERE family_id=?').run(ctx.fam.id);
      q('UPDATE logins SET pin_until=? WHERE token_hash=?').run(until, ctx.tokenHash);
    });
    lim.reset('pin', [ctx.fam.id]);
    return { body: { pinUntil: until } };
  });

  // 交还电脑只撤销这个登录会话的家长权限，保留孩子的登录和其他设备的会话。
  route('POST', '/api/pin/lock', ({ req }) => {
    const ctx = familyAuth(req, { allowDeleting: true });
    q('UPDATE logins SET pin_until = 0, pin_epoch=pin_epoch+1 WHERE token_hash = ?').run(
      ctx.tokenHash,
    );
    return { status: 204 };
  });

  route('POST', '/api/pin/verify', async ({ req, body }) => {
    const ctx = familyAuth(req);
    if (!ctx.fam.pin_hash) fail(409, 'pin not set');
    const ok = await guarded('pin', [ctx.fam.id], LIMITS.family, () =>
      verifySecret(String(body.pin ?? ''), ctx.fam.pin_hash),
    );
    if (!ok) fail(403, 'wrong pin');
    checkPinEpoch(ctx);
    const until = now() + PIN_MS;
    q('UPDATE logins SET pin_until=? WHERE token_hash=?').run(until, ctx.tokenHash);
    return { body: { pinUntil: until } };
  });

  route('DELETE', '/api/family', async ({ req, body, ip }) => {
    const ctx = familyAuth(req);
    needPin(ctx);
    if (String(body.confirmName ?? '').trim() !== ctx.fam.name) fail(400, 'name mismatch');
    const ok = await guarded(
      'login',
      [`a:${ctx.fam.account}`, `ip:${ip}|${ctx.fam.account}`],
      LIMITS.family,
      () => verifySecret(String(body.password ?? ''), ctx.fam.pw_hash),
    );
    if (!ok) fail(403, 'wrong password');
    checkPinEpoch(ctx);
    needPin(ctx);
    await deleteFamily(ctx.fam.id, { type: 'family', id: ctx.fam.id });
    return { status: 204 };
  });

  // ---------- 成员 ----------
  function checkAppearanceAvailability(familyId, member, patch) {
    const settings = member ? memberSettings(member) : {};
    const avatar = patch.avatar === undefined ? undefined : visibleMemberAvatar(patch.avatar);
    const changed = {
      avatar: !member || avatar !== visibleMemberAvatar(member.avatar) ? avatar : undefined,
      avatarFrame: patch.avatarFrame !== settings.avatarFrame ? patch.avatarFrame : undefined,
      nicknameColor:
        patch.nicknameColor !== settings.nicknameColor ? patch.nicknameColor : undefined,
    };
    if (!Object.values(changed).some(Boolean)) return;
    const members = q('SELECT id, avatar, settings_json FROM members WHERE family_id=?')
      .all(familyId)
      .map((row) => ({ id: row.id, avatar: row.avatar, settings: JSON.parse(row.settings_json) }));
    const occupied = occupiedAppearance(members, member?.id);
    for (const [field, value] of Object.entries(changed)) {
      if (value && occupied[field].has(value)) fail(409, 'appearance in use', { field });
    }
  }

  route('POST', '/api/members', ({ req, body }) => {
    const ctx = familyAuth(req);
    needPin(ctx);
    if (!okAvatar(body.avatar) || !okNick(body.nickname)) fail(400, 'bad input');
    return tx(db, () => {
      if (q('SELECT COUNT(*) n FROM members WHERE family_id = ?').get(ctx.fam.id).n >= MAX_MEMBERS)
        fail(409, 'too many members');
      checkAppearanceAvailability(ctx.fam.id, undefined, { avatar: body.avatar });
      const id = randomUUID();
      const t = clock();
      q(
        `INSERT INTO members (id, family_id, nickname, avatar, settings_json, created_at, joined_at, edited_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      ).run(
        id,
        ctx.fam.id,
        body.nickname?.trim() || null,
        body.avatar,
        JSON.stringify(DEFAULT_SETTINGS),
        now(),
        t,
        t,
        t,
      );
      return { status: 201, body: memberOut(q('SELECT * FROM members WHERE id = ?').get(id)) };
    });
  });

  // 自助更换头像只写头像，其他成员资料仍走家长 PIN 接口。
  route('PATCH', '/api/members/:id/avatar', ({ req, body, params }) => {
    const ctx = familyAuth(req);
    return tx(db, () => {
      const m = ownMember(ctx, params.id);
      if (!body || !isMemberAvatar(body.avatar) || Object.keys(body).length !== 1)
        fail(400, 'bad input');
      checkAppearanceAvailability(ctx.fam.id, m, body);
      q('UPDATE members SET avatar=?, edited_at=?, updated_at=? WHERE id=?').run(
        body.avatar,
        now(),
        clock(),
        m.id,
      );
      return { body: memberOut(q('SELECT * FROM members WHERE id = ?').get(m.id)) };
    });
  });

  // 家庭会话只可自助更新这四项外观，独立校验每个传入字段。
  route('PATCH', '/api/members/:id/appearance', ({ req, body, params }) => {
    const ctx = familyAuth(req);
    return tx(db, () => {
      const m = ownMember(ctx, params.id);
      const allowed = {
        avatar: isMemberAvatar,
        nickname: okNick,
        nicknameColor: isNicknameColor,
        avatarFrame: isAvatarFrame,
      };
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'bad input');
      const fields = Object.entries(body);
      if (
        !fields.length ||
        fields.some(([key, value]) => !Object.hasOwn(allowed, key) || !allowed[key](value))
      )
        fail(400, 'bad input');

      checkAppearanceAvailability(ctx.fam.id, m, body);
      const settings = memberSettings(m);
      if (body.nicknameColor !== undefined) settings.nicknameColor = body.nicknameColor;
      if (body.avatarFrame !== undefined) settings.avatarFrame = body.avatarFrame;
      q(
        'UPDATE members SET nickname=?, avatar=?, settings_json=?, edited_at=?, updated_at=? WHERE id=?',
      ).run(
        body.nickname === undefined ? m.nickname : body.nickname?.trim() || null,
        body.avatar ?? m.avatar,
        JSON.stringify(settings),
        now(),
        clock(),
        m.id,
      );
      return { body: memberOut(q('SELECT * FROM members WHERE id = ?').get(m.id)) };
    });
  });

  route('PATCH', '/api/members/:id', ({ req, body, params }) => {
    const ctx = familyAuth(req);
    needPin(ctx);
    return tx(db, () => {
      const m = ownMember(ctx, params.id);
      if (body.avatar !== undefined && !okAvatar(body.avatar)) fail(400, 'bad input');
      if (!okNick(body.nickname)) fail(400, 'bad input');
      const serverNow = now();
      const patch = body.settings === undefined ? {} : checkSettings(body.settings, serverNow);
      if (!patch || (patch.wear && !hasWearItems(patch.wear, JSON.parse(m.badges_json))))
        fail(400, 'bad settings');
      checkAppearanceAvailability(ctx.fam.id, m, { avatar: body.avatar, ...patch });
      const t = clock();
      const settings = memberSettings(m);
      if (patch.postureChecks)
        patch.postureChecks = mergePostureChecks(
          settings.postureChecks ?? [],
          patch.postureChecks,
          serverNow,
        );
      const nextSettings = {
        ...settings,
        ...patch,
        ...(patch.readingMode !== undefined && {
          readingModeAt: Math.max(serverNow, (settings.readingModeAt ?? 0) + 1),
        }),
      };
      q(
        'UPDATE members SET nickname=?, avatar=?, settings_json=?, edited_at=?, updated_at=?, wear_at=? WHERE id=?',
      ).run(
        body.nickname === undefined ? m.nickname : body.nickname?.trim() || null,
        body.avatar ?? m.avatar,
        JSON.stringify(nextSettings),
        now(),
        t,
        patch.wear ? now() : m.wear_at,
        m.id,
      );
      return { body: memberOut(q('SELECT * FROM members WHERE id = ?').get(m.id)) };
    });
  });

  // 新版客户端在文件回读后提交版本，避免在下载期间删除另一设备刚同步的内容。
  const deleteArchivedMember = async ({ req, params, body }, requireConfirmation = false) => {
    const ctx = familyAuth(req);
    needPin(ctx);
    const m = ownMember(ctx, params.id);
    if (body?.archiveRevision !== undefined && body.archiveRevision !== memberArchive(m).revision)
      fail(409, 'archive changed');
    if (requireConfirmation && typeof body.deletionId !== 'string') fail(400, 'bad input');
    if (body.deletionId !== undefined) {
      if (typeof body.archiveRevision !== 'string' || typeof body.deletionId !== 'string')
        fail(400, 'bad input');
      // 确认查询撤销的旧请求永远不能迟到重新执行。
      const used = q('DELETE FROM member_deletion_tokens WHERE member_id=? AND token=?').run(
        m.id,
        body.deletionId,
      );
      if (!used.changes) fail(409, 'deletion cancelled');
    }
    await deleteMember(ctx.fam.id, m.id, { type: 'family', id: ctx.fam.id });
    return { status: 204 };
  };
  route('DELETE', '/api/members/:id', deleteArchivedMember);
  route('DELETE', '/api/members/:id/confirmed', (ctx) => deleteArchivedMember(ctx, true));

  // 只核对同家庭已发出的凭据。撤销仅影响尚未开始的请求。
  route('POST', '/api/members/:id/deletion-check', ({ req, params, body }) => {
    const ctx = familyAuth(req, { allowDeleting: true });
    const { deletionId } = body;
    if (typeof deletionId !== 'string' || !/^[\da-f-]{36}$/.test(deletionId))
      fail(400, 'bad input');
    const id = params.id;
    if (q('SELECT 1 FROM deleted_members WHERE family_id=? AND member_id=?').get(ctx.fam.id, id))
      return { body: { deletionId, state: 'removed' } };
    // 恢复前新建的档案可能既没有本家庭成员行也没有墓碑。只查本家庭，其他家庭的 ID 与未知 ID 同样返回。
    if (!q('SELECT 1 FROM members WHERE family_id=? AND id=?').get(ctx.fam.id, id))
      return { body: { deletionId, state: 'absent' } };
    if (deletingFamilies.has(ctx.fam.id)) return { body: { deletionId, state: 'pending' } };
    q('DELETE FROM member_deletion_tokens WHERE member_id=? AND token=?').run(id, deletionId);
    return { body: { deletionId, state: 'cancelled' } };
  });

  route('GET', '/api/members/:id/export', ({ req, params }) => {
    const ctx = familyAuth(req);
    needPin(ctx);
    const m = ownMember(ctx, params.id);
    return { body: exportMember(m) };
  });

  // 删前存档另走一个接口，保留旧版练习导出文件及其调用方的格式。
  route('GET', '/api/members/:id/archive', ({ req, params, url }) => {
    const ctx = familyAuth(req);
    needPin(ctx);
    const member = ownMember(ctx, params.id);
    const archive = memberArchive(member);
    if (url.searchParams.get('deletion') !== '1') return { body: archive };
    // 每个成员只保留最近一次由家长签发的凭据，换一次文件会废弃旧凭据。
    const deletionId = randomUUID();
    q(`INSERT INTO member_deletion_tokens VALUES (?,?)
      ON CONFLICT(member_id) DO UPDATE SET token=excluded.token`).run(member.id, deletionId);
    return { body: { ...archive, deletionId } };
  });

  /** 一次同步读取单个孩子的可见内容，不导出家庭凭据、已删除作品或其他成员的记录。 */
  function memberArchive(m) {
    const data = {
      familyId: m.family_id,
      profile: memberOut(m),
      ...learningSummary(m.id),
      sessions: q(`SELECT r.*, k.per_key_json FROM records r
        LEFT JOIN record_keys k ON r.member_id=k.member_id AND r.client_id=k.client_id
        WHERE r.member_id = ? ORDER BY r.started_at, r.client_id`)
        .all(m.id)
        .map((r) => ({
          ...recordOut(r),
          ...(r.per_key_json && { perKey: JSON.parse(r.per_key_json) }),
        })),
      familyItems: q(
        'SELECT * FROM family_items WHERE member_id=? AND family_id=? AND deleted=0 ORDER BY id',
      )
        .all(m.id, m.family_id)
        .map(familyItemOut),
    };
    // 时间戳不参与比对，否则即使数据没变化第二次读取也会不一致。
    return { data, revision: sha256(JSON.stringify(data)) };
  }

  function learningSummary(id) {
    return {
      progress: q('SELECT lesson_id, data_json FROM progress WHERE member_id = ?')
        .all(id)
        .map((r) => ({ ...JSON.parse(r.data_json), profileId: id, lessonId: r.lesson_id })),
      keyStats: q('SELECT key, stat_json FROM key_stats WHERE member_id = ?')
        .all(id)
        .map((r) => ({ ...JSON.parse(r.stat_json), profileId: id, key: r.key })),
    };
  }

  function exportMember(m) {
    const mo = memberOut(m);
    const keys = new Map(
      q('SELECT client_id, per_key_json FROM record_keys WHERE member_id = ?')
        .all(m.id)
        .map((r) => [r.client_id, JSON.parse(r.per_key_json)]),
    );
    return {
      app: 'kids-typing',
      version: 1,
      exportedAt: now(),
      profiles: [
        {
          id: mo.id,
          ...(mo.name && { name: mo.name }),
          avatar: mo.avatar,
          createdAt: mo.createdAt,
          editedAt: mo.editedAt,
          settings: mo.settings,
          ...(mo.islandStyleAt !== undefined && {
            islandStyle: mo.islandStyle,
            islandStyleAt: mo.islandStyleAt,
          }),
          games: mo.games,
          badges: mo.badges,
        },
      ],
      ...learningSummary(m.id),
      sessions: q('SELECT * FROM records WHERE member_id = ? ORDER BY started_at')
        .all(m.id)
        .map((r) => {
          const {
            memberId: _m,
            clientId: _c,
            ver: _v,
            medianMs: _md,
            suspicious: _s,
            ...rest
          } = recordOut(r);
          return { ...rest, profileId: m.id, perKey: keys.get(r.client_id) ?? {} };
        }),
    };
  }

  // ---------- 上传 / 下载 ----------
  route('POST', '/api/sync', ({ req, body }) => {
    const ctx = familyAuth(req);
    if (body?.generation !== undefined && body.generation !== pullGeneration)
      fail(409, 'pull generation changed', { generation: pullGeneration });
    const records = Array.isArray(body?.records) ? body.records : [];
    const states = Array.isArray(body?.members) ? body.members : [];
    const items = Array.isArray(body?.familyItems) ? body.familyItems : [];
    if (records.length > 100 || states.length > 20 || items.length > 50)
      fail(413, 'batch too large');
    const fid = ctx.fam.id;
    const members = new Map(
      q('SELECT * FROM members WHERE family_id = ?')
        .all(fid)
        .map((m) => [m.id, m]),
    );
    const deleted = new Set(
      q('SELECT member_id FROM deleted_members WHERE family_id = ?')
        .all(fid)
        .map((r) => r.member_id),
    );
    const gone = new Set();
    const accepted = [];
    const dropped = [];
    const merged = [];
    const itemAcks = [];
    const receivedAt = now();
    // 频率：每个成员每小时最多接受 60 条新记录
    const fresh = new Map();
    for (const r of records) {
      const mid = typeof r?.memberId === 'string' ? r.memberId : '';
      if (!members.has(mid) || typeof r.clientId !== 'string' || getRec.get(mid, r.clientId))
        continue;
      // 注定会因时钟超前被拒绝的记录，不占正常记录的上传额度。
      if (Number.isFinite(r.startedAt) && r.startedAt > receivedAt + MAX_FUTURE_START_MS) continue;
      fresh.set(mid, (fresh.get(mid) ?? 0) + 1);
    }
    for (const [mid, n] of fresh) {
      const recent = q(
        'SELECT COUNT(*) n FROM records WHERE member_id = ? AND received_at > ?',
      ).get(mid, receivedAt - 3600000).n;
      if (recent + n > 60) {
        // 某个成员积压时返回整批所需的最早恢复时刻。
        const clears =
          n <= 60 &&
          q(
            'SELECT received_at FROM records WHERE member_id=? AND received_at>? ORDER BY received_at LIMIT 1 OFFSET ?',
          ).get(mid, receivedAt - 3600000, recent + n - 61);
        fail(429, 'too many records', {
          memberId: mid,
          ...(clears && { retryAfterMs: clears.received_at + 3600000 - receivedAt }),
        });
      }
    }
    // 老客户端也按练习发生顺序重放；同时刻先应用课程解锁，再校验新挑战。
    const timestamp = (r) => (Number.isFinite(r?.startedAt) ? r.startedAt : Infinity);
    records.sort(
      (a, b) =>
        timestamp(a) - timestamp(b) ||
        Number(a?.kind !== 'lesson') - Number(b?.kind !== 'lesson') ||
        Number(a?.refId === CHALLENGE_ID) - Number(b?.refId === CHALLENGE_ID),
    );
    // 与客户端的常规批量大小一致，超出的挑战保留在队列里供后续重传。
    let challengeReplays = 0;
    const allowChallengeReplay = () => challengeReplays++ < MAX_CHALLENGE_REPLAYS_PER_SYNC;
    const badgeRecords = new Map();
    // 相关历史在本批首次需要时加载一次，后续写入只更新当局证据。
    const badgeRowsFor = (id) => {
      if (!badgeRecords.has(id))
        badgeRecords.set(id, new Map(islandBadgeRecords(id).map((row) => [row.clientId, row])));
      return [...badgeRecords.get(id).values()];
    };
    tx(db, () => {
      for (const item of items) {
        const ack = familyItems.write(fid, members, ctx.login.pin_until > receivedAt, item);
        itemAcks.push(ack);
        if (!ack.reason && ack.item && !ack.item.deleted && ack.item.type === 'routebook') {
          awardIslandBadgesForMember(
            fid,
            ack.item.memberId,
            ack.item.createdAt,
            badgeRowsFor(ack.item.memberId),
          );
        }
      }
      for (const r of records) {
        const mid = typeof r?.memberId === 'string' ? r.memberId : '';
        const clientId = typeof r?.clientId === 'string' ? r.clientId : undefined;
        const m = members.get(mid);
        if (!m) {
          if (deleted.has(mid)) gone.add(mid);
          else dropped.push({ memberId: mid, clientId, reason: 'unknown member' });
          continue;
        }
        const existing = clientId && getRec.get(mid, clientId);
        if (
          r.kind === 'activity' &&
          existing?.kind === 'activity' &&
          existing.complete &&
          Number.isInteger(r.ver) &&
          r.ver >= 1 &&
          r.ver <= 1_000_000
        ) {
          accepted.push({
            memberId: mid,
            clientId: r.clientId,
            ver: r.ver,
            ...(existing.suspicious && { suspicious: true }),
          });
          continue;
        }
        // 在事务内读取，包含同一批之前提交的解锁记录。
        const progress =
          r.refId === CHALLENGE_ID || r.kind === 'activity' || r.refId === POSTCARD || r.rain
            ? rewardProgress(mid)
            : undefined;
        const c = checkRecord(r, {
          now: receivedAt,
          memberCreatedAt: m.created_at,
          progress,
          allowChallengeReplay,
          familyItem: (id, ver) => familyItems.forRecord(fid, id, ver),
        });
        if (c.reason) {
          dropped.push({
            memberId: mid,
            clientId,
            reason: c.reason,
            ...(c.retryable && { retryable: true }),
          });
          continue;
        }
        // 活动重放已校验接力顺序和当前棒的成员，此处再核对整队都在登录家庭内。
        const relay = c.activity?.id === 'islands' && c.rec.activity.params.relay;
        if (relay && relay.members.some((id) => !members.has(id))) {
          dropped.push({ memberId: mid, clientId, reason: 'bad activity params' });
          continue;
        }
        // 保留重叠记录供同步和诊断，可疑成绩不计奖励与排名。
        if (overlaps(mid, c)) {
          c.suspicious = true;
          c.rec.score = null;
        }
        if (c.activity?.scoring === 'creative' && c.result.passed) {
          const day = dayStart(c.rec.startedAt);
          const used =
            q(`SELECT count(*) n FROM records WHERE member_id=? AND kind='activity' AND ref_id=?
            AND complete=1 AND suspicious=0 AND started_at>=? AND started_at<?
            AND json_extract(payload_json, '$.activityPassed')=1`).get(
              mid,
              c.rec.refId,
              day,
              day + DAY,
            ).n;
          if (used >= (c.activity.dailyLimit ?? 1)) {
            dropped.push({ memberId: mid, clientId: r.clientId, reason: 'activity daily limit' });
            continue;
          }
        }
        const status = storeRecord(fid, mid, c);
        const badgeEvidence = c.activity || c.rec.postcard || c.rec.refId === POSTCARD;
        if (status === 'accepted' && badgeEvidence && badgeRecords.has(mid)) {
          if (c.suspicious || !c.rec.complete) badgeRecords.get(mid).delete(c.rec.clientId);
          else badgeRecords.get(mid).set(c.rec.clientId, { ...c.rec, memberId: mid });
        }
        if (status === 'accepted' && !c.suspicious) {
          if (c.activity) {
            const ids = activityBadges(c.activity, c.rec.activity, c.result);
            if (ids.length) {
              const current = q('SELECT badges_json FROM members WHERE id=?').get(mid);
              const badges = JSON.parse(current.badges_json);
              for (const id of ids) badges[id] ??= c.rec.startedAt;
              q('UPDATE members SET badges_json=?, updated_at=? WHERE id=?').run(
                JSON.stringify(badges),
                clock(),
                mid,
              );
            }
          }
          if (badgeEvidence && c.rec.complete) {
            awardIslandBadgesForMember(fid, mid, c.rec.startedAt, badgeRowsFor(mid));
          }
        }
        // 已存的版本更高也算确认：客户端可以清队列
        const suspicious = status === 'accepted' ? c.suspicious : existing?.suspicious;
        accepted.push({
          memberId: mid,
          clientId: c.rec.clientId,
          ver: c.rec.ver,
          ...(suspicious && { suspicious: true }),
        });
      }
      for (const s of states) {
        const mid = typeof s?.id === 'string' ? s.id : '';
        const m = members.get(mid);
        if (m)
          merged.push(
            mergeMemberState(
              q('SELECT * FROM members WHERE id = ?').get(mid),
              s,
              badgeRecords.has(mid) ? badgeRowsFor(mid) : undefined,
            ),
          );
        else if (deleted.has(mid)) gone.add(mid);
      }
      // 沿用这次练习写入的事务，顺带归档少量已结束的统计日桶。
      if (accepted.length) {
        try {
          compactDashboardDays(db, receivedAt);
        } catch (error) {
          log(`概览日汇总稍后重试：${error.message}`);
        }
      }
    });
    return { body: { accepted, dropped, gone: [...gone], members: merged, familyItems: itemAcks } };
  });

  const pullPage = createPullPager(db, { memberOut, recordOut, fail });
  const publishPullCursor = db.prepare(`INSERT INTO pull_watermark (singleton,cursor) VALUES (1,?)
    ON CONFLICT(singleton) DO UPDATE SET cursor=excluded.cursor WHERE excluded.cursor > pull_watermark.cursor`);
  route('GET', '/api/pull', ({ req, url }) => {
    const ctx = familyAuth(req);
    const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
    const requestedGeneration = url.searchParams.get('generation');
    if (since > 0 && requestedGeneration !== null && requestedGeneration !== pullGeneration)
      fail(409, 'pull generation changed', { generation: pullGeneration });
    const fid = ctx.fam.id;
    const cursor = last;
    if (url.searchParams.get('paged') === '1') {
      if (!Number.isSafeInteger(since)) fail(400, 'bad pull page');
      const after = url.searchParams.get('after');
      const body = pullPage(fid, since, cursor, weekStart(now()), after, pullGeneration);
      // 先保存实际发布的水位，再给客户端续页；从不接受客户端提出的水位作为新时钟。
      if (after === null && cursor > publishedPullCursor) {
        publishPullCursor.run(cursor);
        publishedPullCursor = cursor;
      }
      return { body };
    }
    const ids = q('SELECT id FROM members WHERE family_id = ?')
      .all(fid)
      .map((m) => m.id);
    const inIds = `(${ids.map(() => '?').join(',') || "''"})`;
    return {
      body: {
        cursor: Number.isSafeInteger(since) ? Math.max(since, cursor) : cursor,
        generation: pullGeneration,
        familyItems: familyItems.changes(fid, since),
        members: q('SELECT * FROM members WHERE family_id = ? AND updated_at > ?')
          .all(fid, since)
          .map(memberOut),
        progress: q(`SELECT * FROM progress WHERE member_id IN ${inIds} AND updated_at > ?`)
          .all(...ids, since)
          .map((r) => ({
            ...JSON.parse(r.data_json),
            profileId: r.member_id,
            lessonId: r.lesson_id,
          })),
        keyStats: q(`SELECT * FROM key_stats WHERE member_id IN ${inIds} AND updated_at > ?`)
          .all(...ids, since)
          .map((r) => ({ ...JSON.parse(r.stat_json), profileId: r.member_id, key: r.key })),
        // 姿势明细继续按原协议传输，其他英文记录只补本周推荐需要的分母。
        records: q(`SELECT r.*, k.per_key_json AS pull_keys_json FROM records r
          LEFT JOIN record_keys k ON k.member_id = r.member_id AND k.client_id = r.client_id
            AND (r.posture_json IS NOT NULL OR (
              r.kind IN ('lesson','drill') AND r.complete=1 AND r.suspicious=0 AND
              r.started_at>=? AND ${NOT_IME}
            ))
          WHERE r.family_id = ? AND r.updated_at > ?`)
          .all(weekStart(now()), fid, since)
          .map(recordOut),
        deleted: q('SELECT member_id FROM deleted_members WHERE family_id = ? AND deleted_at > ?')
          .all(fid, since)
          .map((r) => r.member_id),
      },
    };
  });

  route('GET', '/api/leaderboard', ({ req, url }) => {
    const ctx = familyAuth(req);
    const thisWeek = weekStart(now());
    const p = url.searchParams.get('week');
    const w = p ? parseYmd(p) : thisWeek;
    if (w === null || weekStart(w) > thisWeek || weekStart(w) < thisWeek - 7 * 7 * DAY)
      fail(400, 'bad week');
    const from = weekStart(w);
    const members = q('SELECT * FROM members WHERE family_id = ?')
      .all(ctx.fam.id)
      .map((m) => ({
        id: m.id,
        nickname: m.nickname ?? undefined,
        avatar: m.avatar,
      }));
    const recs = q(
      'SELECT * FROM records WHERE family_id = ? AND started_at >= ? AND started_at < ?',
    )
      .all(ctx.fam.id, from, from + 7 * DAY)
      .map(recordOut);
    const prevHighs = q(
      `SELECT member_id AS memberId, ref_id AS refId, MAX(score) AS score FROM records
        WHERE family_id = ? AND started_at < ? AND kind = 'lesson' AND score IS NOT NULL
          AND complete = 1 AND suspicious = 0
          AND lesson_gamification_pass(ref_id, target_chars, first_try_correct, wpm, cpm, median_ms) = 1
        GROUP BY member_id, ref_id`,
    ).all(ctx.fam.id, from);
    return { body: leaderboard(members, recs, from, prevHighs) };
  });

  const admin = adminRoutes({
    db,
    now,
    fail,
    audit,
    deleteFamily,
    guardFamilyDeletion,
    memberOut,
    recordOut,
    learningSummary,
    readDashboard,
  });

  const corsOk = (o) => origins.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o);
  const jsonOk = (req) =>
    req.method === 'GET' || /^application\/json\b/i.test(req.headers['content-type'] ?? '');

  // ---------- 入口 ----------
  return async (req, res) => {
    const send = (status, body, extraHeaders = {}) => {
      if (res.destroyed) return;
      const h = {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...extraHeaders,
      };
      res.writeHead(status, h);
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (!url.pathname.startsWith('/api/')) return send(404, { error: 'not found' });
      const isAdmin = url.pathname.startsWith('/api/admin/');
      // 家庭接口允许孩子端所在的网站跨站调用（只带令牌，不带 Cookie）
      const origin = req.headers.origin;
      if (!isAdmin && origin && corsOk(origin)) {
        res.setHeader('access-control-allow-origin', origin);
        res.setHeader('vary', 'Origin');
        if (req.method === 'OPTIONS') {
          res.writeHead(204, {
            'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
            'access-control-allow-headers': 'content-type, authorization, x-family-id',
            'access-control-max-age': '86400',
          });
          return res.end();
        }
      }
      if (req.method === 'GET' && url.pathname === '/api/health') {
        try {
          q('SELECT id FROM families LIMIT 1').get();
          q('SELECT 1 FROM members LIMIT 1').get();
          return send(200, {
            ok: true,
            database: 'ok',
            ...(release !== undefined && { release }),
            ...(writeDeletion && {
              deletionJournal: deletionBlocked ? 'needs-recovery' : deletionBusy ? 'busy' : 'ok',
            }),
          });
        } catch {
          return send(503, { ok: false, database: 'unavailable' });
        }
      }
      // 后台用 Cookie，要防跨站请求；家庭接口用令牌，只要求 JSON（跨站必须先预检）
      if (isAdmin ? !csrfOk(req) : !jsonOk(req)) return send(403, { error: 'bad origin' });
      const ip = clientIp(req);
      const table = isAdmin ? admin.routes : routes;
      let methodMismatch = false;
      for (const r of table) {
        const m = r.re.exec(url.pathname);
        if (!m) continue;
        if (r.method !== req.method) {
          methodMismatch = true;
          continue;
        }
        const body = req.method === 'GET' ? {} : await readJson(req);
        if (typeof body !== 'object' || body === null || Array.isArray(body)) fail(400, 'bad body');
        const abort = new AbortController();
        res.once('close', () => abort.abort());
        const out = await r.fn({
          req,
          body,
          url,
          ip,
          params: m.groups ?? {},
          signal: abort.signal,
        });
        const headers = out.cookie ? { 'set-cookie': out.cookie } : {};
        return send(out.status ?? 200, out.body, headers);
      }
      return send(methodMismatch ? 405 : 404, {
        error: methodMismatch ? 'method not allowed' : 'not found',
      });
    } catch (e) {
      if (e instanceof HttpError) {
        const headers = {};
        if (e.extra?.clear && req.url?.startsWith('/api/admin/'))
          headers['set-cookie'] = admin.clearCookie;
        const { clear: _c, ...extra } = e.extra ?? {};
        return send(e.status, { error: e.message, ...extra }, headers);
      }
      log('server error', e?.stack ?? e);
      return send(500, { error: 'server error' });
    }
  };
}
