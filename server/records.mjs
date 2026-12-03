// 练习记录：校验（防刷，family-design 第 7 节）和服务端计算 progress / keyStats（1.8）。
import { applyObservations } from '../src/engine/adaptive';
import { applyAttempt, applyRescueDone } from '../src/engine/progress';
import { imeDrillLessonId, isIme } from '../src/engine/metrics';
import { IME_THREE_STAR_CPM, stars as starsFor, threeStarWpm } from '../src/engine/scoring';
import { LESSONS, TEXT_MAX, TEXT_MIN } from '../src/content/lessons';
import { GAMES } from '../src/content/games';

import { makeBottle } from '../src/content/bottle';
import { POSTCARD, PARTS, totals } from '../src/engine/postcard';

const LESSON = new Map(LESSONS.map((l) => [l.id, l]));
const GAME_IDS = new Set(GAMES.map((g) => `rain:${g.id}`));
const H = 3600000;

const num = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

/** 课程的期望长度区间；加练和随机课只给区间 */
function lengthRange(kind, refId) {
  if (kind === 'drill') return [1, 2000];
  const l = LESSON.get(refId);
  if (l.unit >= 1 && l.unit <= 7) return [TEXT_MIN, TEXT_MAX];
  if (l.gen) return l.ime ? [1, 400] : [20, TEXT_MAX + 20];
  const n = (l.text || ' ').length;
  return [n, n];
}

function readPostcard(r) {
  const raw = r.postcard;
  if (!isObj(raw) || !int(raw.seed, 0, 0xffffffff) || !int(raw.choice, 0, 1) || !isObj(raw.parts))
    return null;
  if (raw.edition !== undefined && raw.edition !== 1 && raw.edition !== 2 && raw.edition !== 3)
    return null;
  const bottle = makeBottle(raw.seed, raw.edition ?? 1);
  const card = {
    ...(raw.edition && { edition: raw.edition }),
    seed: raw.seed,
    choice: raw.choice,
    parts: {},
  };
  for (const key of PARTS) {
    const p = raw.parts[key],
      text = key === 'reply' ? bottle.replies[raw.choice] : bottle[key];
    if (
      !isObj(p) ||
      p.chars !== text.length ||
      !int(p.first, 0, p.chars) ||
      !int(p.extra, 0, 100000) ||
      !int(p.ms, 0, 3 * H) ||
      typeof p.missed !== 'string' ||
      p.missed.length > text.length ||
      ![...p.missed].every((ch) => text.includes(ch))
    )
      return null;
    card.parts[key] = {
      chars: p.chars,
      first: p.first,
      extra: p.extra,
      ms: p.ms,
      missed: p.missed,
    };
  }
  const t = totals(card);
  return r.complete &&
    t.ms === r.durationMs &&
    t.chars === r.targetChars &&
    t.first === r.firstTryCorrect &&
    t.extra === r.extraErrors &&
    r.wpm === 0 &&
    r.cpm === 0
    ? card
    : null;
}

function validPerKey(pk) {
  if (!isObj(pk)) return false;
  const keys = Object.keys(pk);
  if (keys.length > 200) return false;
  return keys.every(
    (k) =>
      k.length <= 4 &&
      isObj(pk[k]) &&
      int(pk[k].n, 0, 10000) &&
      int(pk[k].err, 0, pk[k].n) &&
      (pk[k].medianMs === undefined || pk[k].medianMs === null || num(pk[k].medianMs, 0, 600000)),
  );
}

/** obs: [key, err(0/1), ms|null, confusions[]] */
function validObs(obs) {
  return (
    Array.isArray(obs) &&
    obs.length <= 5000 &&
    obs.every(
      (o) =>
        Array.isArray(o) &&
        o.length === 4 &&
        typeof o[0] === 'string' &&
        o[0].length >= 1 &&
        o[0].length <= 4 &&
        (o[1] === 0 || o[1] === 1) &&
        (o[2] === null || num(o[2], 0, 600000)) &&
        Array.isArray(o[3]) &&
        o[3].length <= 20 &&
        o[3].every((c) => typeof c === 'string' && c.length <= 4),
    )
  );
}

/**
 * 校验一条上传的记录。返回 { reason } 表示丢弃；否则返回规范化的记录和可疑标记。
 * memberCreatedAt：成员的原始创建时间（迁移来的成员用原 createdAt）。
 */
export function checkRecord(r, { now, memberCreatedAt }) {
  if (!isObj(r)) return { reason: 'bad' };
  if (typeof r.clientId !== 'string' || !UUID.test(r.clientId)) return { reason: 'bad clientId' };
  if (!int(r.ver, 1, 1e6)) return { reason: 'bad ver' };
  const { kind, refId } = r;
  if (typeof refId !== 'string') return { reason: 'bad refId' };
  if (kind === 'lesson') {
    if (!LESSON.has(refId)) return { reason: 'bad refId' };
  } else if (kind === 'drill') {
    const imeId = imeDrillLessonId(refId);
    if (
      imeId !== null
        ? !LESSON.get(imeId)?.ime
        : refId !== POSTCARD && refId !== 'daily' && !LESSON.has(refId)
    )
      return { reason: 'bad refId' };
  } else if (kind === 'game') {
    if (!GAME_IDS.has(refId)) return { reason: 'bad refId' };
  } else return { reason: 'bad kind' };
  if (
    !int(r.startedAt, 0, now + 5 * 60000) ||
    r.startedAt < memberCreatedAt - 86400000 ||
    !num(r.durationMs, 0, 3 * H) ||
    typeof r.complete !== 'boolean' ||
    // 游戏的 targetChars 是得分，上限和成员档案里的游戏成绩一致
    !int(r.targetChars, 0, kind === 'game' ? 100000 : 5000) ||
    !int(r.firstTryCorrect, 0, r.targetChars) ||
    !int(r.extraErrors, 0, 100000) ||
    !num(r.accuracy, 0, 1) ||
    !num(r.cpm, 0, 100000) ||
    !num(r.wpm, 0, 100000) ||
    !int(r.maxCombo, 0, 100000) ||
    !(r.medianMs === undefined || r.medianMs === null || num(r.medianMs, 0, 600000))
  )
    return { reason: 'out of range' };
  const perKey = r.perKey ?? {};
  const obs = r.obs ?? [];
  if (!validPerKey(perKey) || !validObs(obs)) return { reason: 'bad keys' };

  const mail = kind === 'drill' && refId === POSTCARD;
  const postcard = mail ? readPostcard(r) : null;
  if (mail && (!postcard || obs.length || Object.keys(perKey).length))
    return { reason: 'bad postcard' };
  let suspicious =
    !!postcard &&
    ['english', 'pinyin'].some((k) => postcard.parts[k].ms < postcard.parts[k].chars * 40);
  if (kind !== 'game') {
    if (r.targetChars > 0 && Math.abs(r.accuracy - r.firstTryCorrect / r.targetChars) > 0.01)
      return { reason: 'accuracy mismatch' };
    if (r.complete) {
      const [lo, hi] = lengthRange(kind, refId);
      if (r.targetChars < lo || r.targetChars > hi) return { reason: 'length mismatch' };
      const l = kind === 'lesson' ? LESSON.get(refId) : undefined;
      // 中文课整词上屏、引导课不计速度：不做速度校验
      const skipSpeed = mail || isIme(r) || l?.kind === 'guide';
      const min = r.durationMs / 60000;
      if (!skipSpeed) {
        const expect = min > 0 ? r.targetChars / 5 / min : Infinity;
        suspicious ||= Math.abs(r.wpm - expect) > expect * 0.1;
        suspicious ||= r.wpm > 150 || r.durationMs < r.targetChars * 40;
      }
      const vals = Object.values(perKey);
      if (vals.length && !skipSpeed) {
        const n = vals.reduce((a, p) => a + p.n, 0);
        const err = vals.reduce((a, p) => a + p.err, 0);
        suspicious ||= n !== r.targetChars || err !== n - r.firstTryCorrect;
      }
    }
  } else {
    // 游戏：targetChars = 得分。每分钟 200 分以上不可能
    suspicious ||=
      r.durationMs > 0 ? r.targetChars / (r.durationMs / 60000) > 200 : r.targetChars > 0;
  }
  return {
    rec: {
      clientId: r.clientId,
      ver: r.ver,
      kind,
      refId,
      startedAt: r.startedAt,
      durationMs: r.durationMs,
      complete: r.complete,
      targetChars: r.targetChars,
      firstTryCorrect: r.firstTryCorrect,
      extraErrors: r.extraErrors,
      accuracy: r.accuracy,
      cpm: r.cpm,
      wpm: r.wpm,
      maxCombo: r.maxCombo,
      medianMs: r.medianMs ?? null,
      ...(postcard && { postcard }),
    },
    perKey,
    obs,
    suspicious,
  };
}

/**
 * 一条记录第一次以"已完成"被接受时，按 engine 规则更新 progress 和 keyStats。
 * 返回 { lesson?: [lessonId, progress], keyStats?: {key: stat} }。
 */
export function applyRecord(rec, obs, progressOf, keyStats, now) {
  const out = {};
  if (rec.kind === 'lesson') {
    const l = LESSON.get(rec.refId);
    const stars = starsFor(
      l.unit,
      rec.accuracy,
      l.kind === 'quiz' && !l.ime ? (rec.medianMs ?? undefined) : undefined,
      l.ime ? rec.cpm >= IME_THREE_STAR_CPM : rec.wpm >= threeStarWpm(l.unit),
    );
    const { next } = applyAttempt(
      l,
      progressOf(l.id),
      { stars, accuracy: rec.accuracy, wpm: rec.wpm },
      rec.startedAt + rec.durationMs,
    );
    out.lesson = [l.id, next];
  } else if (rec.kind === 'drill' && rec.refId !== POSTCARD && rec.refId !== 'daily') {
    const lessonId = imeDrillLessonId(rec.refId) ?? rec.refId;
    out.lesson = [lessonId, applyRescueDone(progressOf(lessonId))];
  }
  if (obs.length && !isIme(rec)) {
    const o = obs.map(([key, err, ms, confusions]) => ({
      key,
      err: err === 1,
      ...(ms !== null && { ms }),
      confusions,
    }));
    const keys = new Set(o.map((x) => x.key));
    const cur = Object.fromEntries(
      [...keys].flatMap((k) => (keyStats(k) ? [[k, keyStats(k)]] : [])),
    );
    const next = applyObservations(cur, o, now);
    out.keyStats = Object.fromEntries([...keys].map((k) => [k, next[k]]));
  }
  return out;
}

export const recordOut = (r) => ({
  ...(r.postcard_json && { postcard: JSON.parse(r.postcard_json) }),
  memberId: r.member_id,
  clientId: r.client_id,
  ver: r.ver,
  kind: r.kind,
  refId: r.ref_id,
  startedAt: r.started_at,
  durationMs: r.duration_ms,
  complete: !!r.complete,
  targetChars: r.target_chars,
  firstTryCorrect: r.first_try_correct,
  extraErrors: r.extra_errors,
  accuracy: r.accuracy,
  cpm: r.cpm,
  wpm: r.wpm,
  maxCombo: r.max_combo,
  medianMs: r.median_ms,
  suspicious: !!r.suspicious,
});
