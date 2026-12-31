// 练习记录：校验（防刷，family-design 第 7 节）和服务端计算 progress / keyStats（1.8）。
import { checkActivityRecord } from './activity-records.mjs';
import { applyObservations } from '../src/engine/adaptive';
import { applyAttempt, applyRescueDone, isClearedAt } from '../src/engine/progress';
import { imeDrillLessonId, isIme, unitCleared } from '../src/engine/metrics';
import { cpm, lessonStars, median } from '../src/engine/scoring';
import { isScoreVersion, MAX_UPLOADED_CONFUSIONS, replayRun } from '../src/engine/combo';
import { FINGER_IDS } from '../src/engine/fingers';
import { POSTURE, POSTURE_FLAGS } from '../src/engine/posture';
import { coralCorrect, CORAL_QUESTIONS } from '../src/engine/coral';
import {
  BOUNTY_MAX_WEAK_KEYS,
  CHALLENGE_ID,
  CHALLENGE_UNIT,
  LESSONS,
  TEXT_MAX,
  TEXT_MIN,
  legacyChallengeText,
  pickBounty,
} from '../src/content/lessons';
import {
  challengeKeys,
  challengeText,
  CHALLENGE_MAX_CHARS,
  CHALLENGE_MAX_WEAK_KEYS,
  CHALLENGE_MIN_CHARS,
  CHALLENGE_MIN_WEAK_KEYS,
} from '../src/content/challenge';
import { CLOCK_TOO_FAR_AHEAD, ymd } from '../src/engine/time';
import { activityContext } from '../src/activities/index';
import { limitedJson } from '../src/engine/bounded-json';
import { verifyRain } from '../src/engine/rain';
import { MAX_ACTIVE_INTERVALS } from '../src/engine/active-intervals';
import { GAMES } from '../src/content/games';

import { makeBottle } from '../src/content/bottle';
import { POSTCARD, PARTS, MAIL_TIERS, mailTier, replayMail, totals } from '../src/engine/postcard';

const LESSON = new Map(LESSONS.map((l) => [l.id, l]));
const GAME_IDS = new Set(GAMES.map((g) => `rain:${g.id}`));
const H = 3600000;
export const MAX_DURATION_MS = 3 * H;
export const MAX_FUTURE_START_MS = H;

const num = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** 有界校验本局未亮屏提示的首次正确次数映射，防止超大对象写入。 */
function readUnhintedKeys(raw) {
  if (!isObj(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length > 200) return null;
  const out = {};
  for (const k of keys) {
    if (FORBIDDEN_KEYS.has(k) || k.length < 1 || k.length > 4) return null;
    const v = raw[k];
    if (!int(v, 0, 10000)) return null;
    out[k] = v;
  }
  return limitedJson(out, 4096) ? out : null;
}

/** 有界校验本局错键混淆矩阵，防止恶意嵌套或超大 JSON。 */
function readSessionConfusions(raw) {
  if (!isObj(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length > 200) return null;
  const out = {};
  for (const k of keys) {
    if (FORBIDDEN_KEYS.has(k) || k.length < 1 || k.length > 4) return null;
    const row = raw[k];
    if (!isObj(row)) return null;
    const pressedKeys = Object.keys(row);
    if (pressedKeys.length > 50) return null;
    const cleanRow = {};
    for (const pressed of pressedKeys) {
      if (FORBIDDEN_KEYS.has(pressed) || pressed.length < 1 || pressed.length > 4) return null;
      const count = row[pressed];
      if (!int(count, 0, 10000)) return null;
      cleanRow[pressed] = count;
    }
    out[k] = cleanRow;
  }
  return limitedJson(out, 8192) ? out : null;
}

/** 接收有限的汇总字段，丢弃额外字段，指法数据不参与防刷。 */
function readPosture(raw, maxChars) {
  if (!isObj(raw)) return null;
  const {
    v,
    pairs,
    altRatio,
    distRatio,
    rollover,
    wordStartRatio,
    slowFinger,
    shiftWrongSide,
    flag,
  } = raw;
  if (
    v !== 1 ||
    !int(pairs, 0, Math.max(0, maxChars - 1)) ||
    ![altRatio, distRatio, wordStartRatio].every((n) => num(n, 0, POSTURE.maxGapMs)) ||
    !num(rollover, 0, 1) ||
    (slowFinger !== undefined && !FINGER_IDS.includes(slowFinger)) ||
    !int(shiftWrongSide, 0, maxChars) ||
    !POSTURE_FLAGS.includes(flag)
  )
    return null;
  return {
    v,
    pairs,
    altRatio,
    distRatio,
    rollover,
    wordStartRatio,
    ...(slowFinger !== undefined && { slowFinger }),
    shiftWrongSide,
    flag,
  };
}

/** 课程的期望长度区间；加练和随机课只给区间 */
function lengthRange(kind, refId, coral, ime) {
  const l = LESSON.get(imeDrillLessonId(refId) ?? refId);
  if (coral && ime)
    return [
      CORAL_QUESTIONS,
      CORAL_QUESTIONS * Math.max(...[...l.imeRules.words].map((w) => w.length)),
    ];
  if (l?.imeRules && ime) return [1, l.imeRules.maxChars];
  if (kind === 'drill') return [1, 2000];
  if (l.unit >= 1 && l.unit <= 7) return [TEXT_MIN, TEXT_MAX];
  if (l.gen) return [20, TEXT_MAX + 20];
  const n = (l.text || ' ').length;
  return [n, n];
}

function readPostcard(r) {
  const raw = r.postcard;
  if (!isObj(raw) || !int(raw.seed, 0, 0xffffffff) || !int(raw.choice, 0, 1) || !isObj(raw.parts))
    return null;
  if (raw.edition !== undefined && !int(raw.edition, 1, 6)) return null;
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
      (pk[k].medianMs === undefined ||
        pk[k].medianMs === null ||
        num(pk[k].medianMs, 0, MAX_DURATION_MS)),
  );
}

/** obs: [key, err(0/1), ms|null, confusions[], wordEnd?]，第五项只在中文词尾出现。 */
function validObs(obs) {
  return (
    Array.isArray(obs) &&
    obs.length <= 5000 &&
    obs.every(
      (o) =>
        Array.isArray(o) &&
        (o.length === 4 || (o.length === 5 && o[4] === 1)) &&
        typeof o[0] === 'string' &&
        o[0].length >= 1 &&
        o[0].length <= 4 &&
        (o[1] === 0 || o[1] === 1) &&
        (o[2] === null || num(o[2], 0, MAX_DURATION_MS)) &&
        Array.isArray(o[3]) &&
        o[3].length <= MAX_UPLOADED_CONFUSIONS &&
        o[3].every((c) => typeof c === 'string' && c.length <= 4),
    )
  );
}

/** 校验开局参数，复算赏金位置和顺序。 */
function validBounty(r, text, lesson) {
  const { bounty, bountySeed, bountyWeak } = r;
  if (
    !isScoreVersion(r.scoreVer) ||
    !r.complete ||
    lesson?.kind !== 'lesson' ||
    lesson.ime ||
    text.length !== r.targetChars ||
    !int(bountySeed, 0, 0xffffffff) ||
    !Array.isArray(bountyWeak) ||
    bountyWeak.length > BOUNTY_MAX_WEAK_KEYS ||
    new Set(bountyWeak).size !== bountyWeak.length ||
    !bountyWeak.every((key) => lesson.learned.includes(key)) ||
    !Array.isArray(bounty)
  )
    return false;
  const expected = pickBounty(text, lesson, bountySeed, bountyWeak);
  return (
    expected.length > 0 &&
    bounty.length === expected.length &&
    expected.every(([start, end], i) => {
      const range = bounty[i];
      return Array.isArray(range) && range.length === 2 && range[0] === start && range[1] === end;
    })
  );
}

/** 旧观测没有词尾字段，既有中文客户端也没有上传观测。 */
function readObservations(obs) {
  return obs.map(([key, err, ms, confusions, wordEnd]) => ({
    key,
    err: err === 1,
    ...(ms !== null && { ms }),
    confusions,
    ...(wordEnd === 1 && { wordEnd: true }),
  }));
}

/** 重算之前核对逐字观测、汇总和中文词边界，区分用时无法核实的旧局。 */
function matchesRun(r, obs, imeWords) {
  const firstMs = r.firstMs === undefined ? 0 : r.firstMs;
  if (obs.length !== r.targetChars || !num(firstMs, 0, r.durationMs) || (firstMs && !obs[0].err))
    return false;
  let elapsed = firstMs;
  let firstTryCorrect = 0;
  let extraErrors = 0;
  let truncated = false;
  let word = '';
  for (const [i, o] of obs.entries()) {
    const n = o.confusions.length;
    const missed = n > 0;
    if (
      o.key.length !== 1 ||
      (i === 0 ? o.ms !== undefined : o.ms === undefined) ||
      (!imeWords && o.wordEnd) ||
      o.err !== missed
    )
      return false;
    elapsed += o.ms ?? 0;
    if (!o.err) firstTryCorrect++;
    extraErrors += Math.max(0, n - 1);
    truncated ||= n === MAX_UPLOADED_CONFUSIONS;
    if (imeWords) {
      word += o.key;
      if (o.wordEnd) {
        if (!imeWords.has(word)) return false;
        word = '';
      }
    }
  }
  // Session.activeMs 从首次按键到末字订正，已扣暂停。首字无 ms，
  // 所以首次按错至首字订正的 firstMs 加上后续 Σms 才等于有效用时。
  if (
    word !== '' ||
    firstTryCorrect !== r.firstTryCorrect ||
    (truncated ? r.extraErrors < extraErrors : r.extraErrors !== extraErrors) ||
    elapsed > r.durationMs + Math.max(50, obs.length)
  )
    return false;
  if (elapsed + 0.000001 >= r.durationMs) return true;
  // 旧客户端首字订正过时仍可保存练习，但不能用不完整的时间重放计分。
  return !isScoreVersion(r.scoreVer) && r.firstMs === undefined && obs[0].err ? 'legacy' : false;
}

/** 用服务端的解锁进度限制快照里可出现的键，重放只使用该局参数。 */
function validChallengeSnapshot({ challengeSeed, challengeWeak, challengeWeakHand }, progress) {
  if (
    !int(challengeSeed, 0, 0xffffffff) ||
    !Array.isArray(challengeWeak) ||
    challengeWeak.length < CHALLENGE_MIN_WEAK_KEYS ||
    challengeWeak.length > CHALLENGE_MAX_WEAK_KEYS ||
    new Set(challengeWeak).size !== challengeWeak.length ||
    (challengeWeakHand !== undefined && challengeWeakHand !== 'L' && challengeWeakHand !== 'R')
  )
    return false;
  const unlocked = challengeKeys(progress, true);
  return challengeWeak.every((key) => unlocked.includes(key));
}

/** 活跃区间与重放用时核对，避免通过空区间绕过并发检查。 */
function readActiveIntervals(raw, rec, now, creative = false) {
  if (!Array.isArray(raw) || raw.length > MAX_ACTIVE_INTERVALS) return null;
  let last = rec.startedAt;
  let total = 0;
  const intervals = [];
  for (const interval of raw) {
    if (!Array.isArray(interval) || interval.length !== 2) return null;
    const [start, end] = interval;
    if (!int(start, last, now + 5 * 60000) || !int(end, start + 1, now + 5 * 60000)) return null;
    total += end - start;
    last = end;
    intervals.push([start, end]);
  }
  if (
    total > MAX_DURATION_MS ||
    total < Math.floor(rec.durationMs) ||
    (!creative && total > Math.ceil(rec.durationMs))
  )
    return null;
  return intervals;
}

/**
 * 校验一条上传的记录。返回 { reason } 表示丢弃；否则返回规范化的记录和可疑标记。
 * memberCreatedAt：成员的原始创建时间（迁移来的成员用原 createdAt）。
 */
export function checkRecord(
  r,
  { now, memberCreatedAt, progress = {}, allowChallengeReplay, familyItem },
) {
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
        : refId !== POSTCARD && refId !== 'daily' && refId !== CHALLENGE_ID && !LESSON.has(refId)
    )
      return { reason: 'bad refId' };
  } else if (kind === 'game') {
    if (!GAME_IDS.has(refId)) return { reason: 'bad refId' };
  } else if (kind !== 'activity') return { reason: 'bad kind' };
  const coralLesson = LESSON.get(refId);
  if (
    r.coral !== undefined &&
    (r.coral !== true || kind !== 'drill' || !coralLesson || coralLesson.kind === 'guide')
  )
    return { reason: 'bad coral' };
  if (
    !int(r.startedAt, 0, Number.MAX_SAFE_INTEGER) ||
    r.startedAt < memberCreatedAt - 86400000 ||
    !num(r.durationMs, 0, MAX_DURATION_MS) ||
    typeof r.complete !== 'boolean' ||
    // 游戏的 targetChars 是得分，上限和成员档案里的游戏成绩一致
    !int(r.targetChars, 0, kind === 'game' ? 100000 : 5000) ||
    !int(r.firstTryCorrect, 0, r.targetChars) ||
    !int(r.extraErrors, 0, 100000) ||
    !num(r.accuracy, 0, 1) ||
    !num(r.cpm, 0, 100000) ||
    !num(r.wpm, 0, 100000) ||
    !int(r.maxCombo, 0, 100000) ||
    !(r.medianMs === undefined || r.medianMs === null || num(r.medianMs, 0, MAX_DURATION_MS))
  )
    return { reason: 'out of range' };
  // 极端超前的时间无法很快追上，校验挑战前就永久拒绝，避免占住成员的同步队列。
  if (r.startedAt > now + MAX_FUTURE_START_MS) return { reason: CLOCK_TOO_FAR_AHEAD };
  if (kind === 'activity') {
    if (r.startedAt > now + 5 * 60000) return { reason: 'out of range', retryable: true };
    const checked = checkActivityRecord(r, { progress, familyItem, now });
    if (checked.reason || r.activeIntervals === undefined) return checked;
    const intervals = readActiveIntervals(
      r.activeIntervals,
      checked.rec,
      now,
      checked.activity.scoring === 'creative',
    );
    return intervals ? { ...checked, intervals } : { reason: 'bad active intervals' };
  }
  if (r.scoreVer !== undefined && !isScoreVersion(r.scoreVer))
    return { reason: 'bad score version' };
  const perKey = r.perKey ?? {};
  const obs = r.obs ?? [];
  if (refId === CHALLENGE_ID) {
    // 所有挑战都必须先解锁。先用常量时间排除无效长度，再逐字验证和重放。
    if (!unitCleared(CHALLENGE_UNIT, LESSONS, progress)) return { reason: 'challenge locked' };
    if (!int(r.targetChars, CHALLENGE_MIN_CHARS, CHALLENGE_MAX_CHARS))
      return { reason: 'length mismatch' };
    if (
      Array.isArray(obs) &&
      (obs.length > r.targetChars || (r.complete && obs.length !== r.targetChars))
    )
      return { reason: 'challenge mismatch' };
  }
  if (!validPerKey(perKey) || !validObs(obs)) return { reason: 'bad keys' };
  const text = obs.map(([key]) => key).join('');
  const l = kind === 'lesson' ? LESSON.get(refId) : undefined;
  if (
    (r.bounty !== undefined || r.bountySeed !== undefined || r.bountyWeak !== undefined) &&
    !validBounty(r, text, l)
  )
    return { reason: 'bad bounty' };
  const { challengeSeed, challengeWeak, challengeWeakHand } = r;
  const hasChallengeSnapshot =
    challengeSeed !== undefined || challengeWeak !== undefined || challengeWeakHand !== undefined;
  if (hasChallengeSnapshot && (refId !== CHALLENGE_ID || !validChallengeSnapshot(r, progress)))
    return { reason: 'bad challenge snapshot' };
  if (refId === CHALLENGE_ID) {
    if (hasChallengeSnapshot && allowChallengeReplay && !allowChallengeReplay())
      return { reason: 'challenge replay limit', retryable: true };
    const target = hasChallengeSnapshot
      ? challengeText(challengeSeed, challengeWeak, challengeWeakHand)
      : legacyChallengeText(ymd(r.startedAt));
    if (r.complete ? text !== target : !target.startsWith(text))
      return { reason: 'challenge mismatch' };
    if (r.targetChars !== target.length) return { reason: 'length mismatch' };
  }

  const mail = kind === 'drill' && refId === POSTCARD;
  const postcard = mail ? readPostcard(r) : null;
  let mailReplay;
  if (mail && (!postcard || obs.length || Object.keys(perKey).length))
    return { reason: 'bad postcard' };
  if (r.mailEvidence !== undefined) {
    if (!postcard) return { reason: 'bad postcard evidence' };
    const bottle = makeBottle(postcard.seed, postcard.edition ?? 1);
    mailReplay = replayMail(
      postcard,
      bottle,
      r.mailEvidence,
      Math.max(0, memberCreatedAt - 86400000),
      now + 5 * 60000,
    );
    if (!mailReplay || mailReplay.startedAt > r.startedAt)
      return { reason: 'bad postcard evidence' };
  }
  const tier = postcard && MAIL_TIERS[mailTier(postcard.edition) - 1];
  if (
    tier &&
    (mailReplay || postcard.edition >= 4) &&
    !activityContext(progress, undefined, undefined, mailReplay?.startedAt ?? r.startedAt).cleared(
      tier.lesson,
    )
  )
    return { reason: 'postcard locked' };
  const mode =
    kind === 'game' && r.rain !== undefined
      ? GAMES.find((g) => `rain:${g.id}` === refId)
      : undefined;
  const atStart = mode && activityContext(progress, undefined, undefined, r.startedAt);
  const verifiedRain =
    mode && isClearedAt(progress[mode.unlockAfter], r.startedAt)
      ? verifyRain(mode.id, r.rain, r.durationMs, atStart.learnedKeys)
      : null;
  const rain = verifiedRain?.run;
  if (r.rain !== undefined && (!rain || !r.complete || obs.length || Object.keys(perKey).length))
    return { reason: 'bad rain evidence' };
  let intervals = mailReplay?.intervals;
  if (r.activeIntervals !== undefined) {
    intervals = rain && readActiveIntervals(r.activeIntervals, r, now);
    if (!intervals) return { reason: 'bad active intervals' };
  }
  let suspicious =
    !!postcard &&
    ['english', 'pinyin'].some((k) => postcard.parts[k].ms < postcard.parts[k].chars * 40);
  const ime = isIme(r);
  let unhintedKeys;
  if (r.unhintedKeys !== undefined) {
    unhintedKeys = readUnhintedKeys(r.unhintedKeys);
    if (!unhintedKeys) return { reason: 'bad unhintedKeys' };
  }
  if (r.alwaysHint !== undefined && typeof r.alwaysHint !== 'boolean') {
    return { reason: 'bad alwaysHint' };
  }
  let sessionConfusions;
  if (r.sessionConfusions !== undefined) {
    sessionConfusions = readSessionConfusions(r.sessionConfusions);
    if (!sessionConfusions) return { reason: 'bad sessionConfusions' };
  }
  // 观察只附在支持的完整英文练习上，汇总无效时主记录仍照常校验和计分。
  const posture =
    r.complete &&
    kind !== 'game' &&
    !mail &&
    !ime &&
    coralLesson?.kind !== 'guide' &&
    refId !== '1-1'
      ? readPosture(r.posture, r.targetChars)
      : undefined;
  let charsPerMinute = r.cpm;
  if (kind !== 'game') {
    if (r.targetChars > 0 && Math.abs(r.accuracy - r.firstTryCorrect / r.targetChars) > 0.01)
      return { reason: 'accuracy mismatch' };
    if (r.complete) {
      const [lo, hi] = lengthRange(kind, refId, r.coral, ime);
      if (r.targetChars < lo || r.targetChars > hi) return { reason: 'length mismatch' };
      // 中文整词上屏，只核对字速汇总；引导课和明信片不核对英文语速。
      if (ime) {
        charsPerMinute = cpm(r.targetChars, r.durationMs);
        // 用上传值的允许区间判断，边界 10% 仍通过。
        suspicious ||= r.cpm < charsPerMinute * 0.9 || r.cpm > charsPerMinute * 1.1;
      }
      const skipSpeed = mail || ime || l?.kind === 'guide';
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
    // 字母雨仍按消掉数升级，含连击奖励的最高可达速率也低于每分钟 200 分。
    if (!rain) {
      suspicious ||= r.maxCombo > r.targetChars;
      suspicious ||=
        r.durationMs > 0 ? r.targetChars / (r.durationMs / 60000) > 200 : r.targetChars > 0;
    }
  }
  let scored;
  let coralAnswers = 0;
  let medianMs = r.medianMs ?? null;
  if (
    r.complete &&
    r.targetChars > 0 &&
    (obs.length || isScoreVersion(r.scoreVer)) &&
    kind !== 'game' &&
    !mail &&
    l?.kind !== 'guide'
  ) {
    const observations = readObservations(obs);
    const source = LESSON.get(imeDrillLessonId(refId) ?? refId);
    const matched = matchesRun(r, observations, ime ? source.imeRules.words : undefined);
    if (matched === true) {
      const unit = source?.unit ?? CHALLENGE_UNIT;
      if (r.coral) coralAnswers = coralCorrect(observations, ime);
      scored = replayRun({
        observations,
        unit,
        ime,
        bounty: r.bounty,
        complete: true,
        extraErrors: r.extraErrors,
        scoreVer: r.scoreVer ?? 1,
      });
      medianMs =
        median(observations.slice(1).flatMap((o) => (o.ms === undefined ? [] : [o.ms]))) ?? null;
    } else if (!matched) suspicious = true;
  }
  if (r.startedAt > now + 5 * 60000) return { reason: 'out of range', retryable: true };
  return {
    rec: {
      clientId: r.clientId,
      ver: r.ver,
      kind,
      refId,
      ...(r.coral && { coral: true }),
      startedAt: r.startedAt,
      durationMs: r.durationMs,
      complete: r.complete,
      targetChars: rain?.score ?? r.targetChars,
      firstTryCorrect: rain?.score ?? r.firstTryCorrect,
      extraErrors: r.extraErrors,
      accuracy: scored ? r.firstTryCorrect / r.targetChars : r.accuracy,
      cpm: charsPerMinute,
      wpm: r.wpm,
      maxCombo: rain?.maxCombo ?? mailReplay?.best ?? scored?.maxCombo ?? r.maxCombo,
      medianMs,
      score: suspicious ? null : (rain?.score ?? scored?.breakdown.total ?? null),
      ...(rain && {
        rain: verifiedRain.evidence,
        rainLevel: rain.level,
        rainCorrectChars: rain.correctChars,
      }),
      ...(r.bounty && { bounty: r.bounty, bountySeed: r.bountySeed, bountyWeak: r.bountyWeak }),
      ...(hasChallengeSnapshot && { challengeSeed, challengeWeak, challengeWeakHand }),
      ...(postcard && { postcard }),
      ...(mailReplay && { postcardVerified: true }),
      ...(posture && { posture }),
      ...(kind !== 'game' && !mail && unhintedKeys !== undefined && { unhintedKeys }),
      ...(kind !== 'game' && !mail && r.alwaysHint !== undefined && { alwaysHint: r.alwaysHint }),
      ...(kind !== 'game' && !mail && sessionConfusions !== undefined && { sessionConfusions }),
      ...(scored && { scoreVer: r.scoreVer ?? 1 }),
    },
    perKey,
    obs,
    intervals,
    suspicious,
    coralAnswers,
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
    const stars = lessonStars(l, rec);
    const { next } = applyAttempt(
      l,
      progressOf(l.id),
      { stars, accuracy: rec.accuracy, wpm: rec.wpm },
      rec.startedAt + rec.durationMs,
    );
    out.lesson = [l.id, next];
  } else if (
    rec.kind === 'drill' &&
    !rec.coral &&
    rec.refId !== POSTCARD &&
    rec.refId !== 'daily' &&
    rec.refId !== CHALLENGE_ID
  ) {
    const lessonId = imeDrillLessonId(rec.refId) ?? rec.refId;
    out.lesson = [lessonId, applyRescueDone(progressOf(lessonId), rec.startedAt + rec.durationMs)];
  }
  if (obs.length && !isIme(rec)) {
    const o = readObservations(obs);
    const keys = new Set(o.map((x) => x.key));
    const cur = Object.fromEntries(
      [...keys].flatMap((k) => (keyStats(k) ? [[k, keyStats(k)]] : [])),
    );
    const next = applyObservations(cur, o, now);
    out.keyStats = Object.fromEntries([...keys].map((k) => [k, next[k]]));
  }
  return out;
}

/** 下载保留可疑标记、早期赏金位置与姿势明细。本周的其他练习只返回逐键次数、错误数。 */
export function recordOut(r) {
  const bounty = r.bounty_json && JSON.parse(r.bounty_json);
  const payload = r.payload_json && JSON.parse(r.payload_json);
  const rain = payload?.rain;
  const pullKeys = r.pull_keys_json ? JSON.parse(r.pull_keys_json) : null;
  const perKey = r.posture_keys_json
    ? JSON.parse(r.posture_keys_json)
    : pullKeys && !r.posture_json
      ? Object.fromEntries(Object.entries(pullKeys).map(([key, { n, err }]) => [key, { n, err }]))
      : pullKeys;
  return {
    ...(payload?.activity && {
      activity: payload.activity,
      activityPassed: payload.activityPassed,
      ...(payload.activityRewardVer && { activityRewardVer: payload.activityRewardVer }),
    }),
    ...(rain && {
      rain: { v: rain.v, seed: rain.seed, keys: rain.keys, events: rain.events },
      rainLevel: payload.rainLevel,
      ...(Number.isSafeInteger(payload.rainCorrectChars) && {
        rainCorrectChars: payload.rainCorrectChars,
      }),
    }),
    ...(payload?.postcardVerified === true && { postcardVerified: true }),
    ...(payload?.unhintedKeys !== undefined && { unhintedKeys: payload.unhintedKeys }),
    ...(payload?.alwaysHint !== undefined && { alwaysHint: payload.alwaysHint }),
    ...(payload?.sessionConfusions !== undefined && {
      sessionConfusions: payload.sessionConfusions,
    }),
    ...(r.coral && { coral: true, coralCorrect: r.coral_correct }),
    ...(r.postcard_json && { postcard: JSON.parse(r.postcard_json) }),
    ...(r.posture_json && { posture: JSON.parse(r.posture_json) }),
    ...(perKey && Object.keys(perKey).length && { perKey }),
    ...(r.challenge_json && JSON.parse(r.challenge_json)),
    ...(Array.isArray(bounty) ? { bounty } : bounty),
    score: r.score ?? null,
    ...(r.kind !== 'activity' &&
      r.kind !== 'game' &&
      r.score != null && { scoreVer: r.score_ver ?? 1 }),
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
  };
}
