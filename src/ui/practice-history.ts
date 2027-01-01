import { isGamificationPass } from '../engine/combo';
import { weekStart, DAY } from '../engine/time';
import type { SessionRec } from '../store/db';

/** 地图、续练和结算只读这些字段。原始重放、按键证据等继续由仓库保存。 */
export function practiceRow(s: SessionRec, keepKeys = false): SessionRec {
  const {
    id,
    profileId,
    clientId,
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
    medianMs,
    suspicious,
    syncRejection,
    coral,
    posture,
    postcard,
  } = s;
  return {
    id,
    profileId,
    clientId,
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
    medianMs,
    suspicious,
    syncRejection,
    coral,
    posture,
    postcard,
    perKey: keepKeys ? s.perKey : {},
  };
}

export const practiceSince = (now: number) => weekStart(now) - 7 * DAY;

// 修补珊瑚只看每课最近一次通关的错键，不让之前每局的按键树留在界面。
const passed = (s: SessionRec) => s.kind === 'lesson' && isGamificationPass(s);

export function recentPractice(rows: readonly SessionRec[]) {
  const last = new Set<string>();
  const recent: SessionRec[] = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!;
    const keep = !last.has(row.refId) && passed(row);
    if (keep) last.add(row.refId);
    recent.push(practiceRow(row, keep));
  }
  return recent.reverse();
}

export function appendPractice(rows: readonly SessionRec[], saved: SessionRec, now: number) {
  const since = practiceSince(now);
  const recent = rows.filter((row) => row.id !== saved.id && row.startedAt >= since);
  if (saved.startedAt < since) return recent;
  const keep = passed(saved);
  if (keep) {
    const i = recent.findLastIndex((row) => row.refId === saved.refId && passed(row));
    if (i >= 0) recent[i] = practiceRow(recent[i]!);
  }
  recent.push(practiceRow(saved, keep));
  return recent;
}
