// 根据本局真实输入给出一条达标建议，生成不参与解锁和奖励的短练。by AI.Coding
import { roundTrip, type ImeWord, type Lesson } from '../content/lessons';
import {
  IME_THREE_STAR_CPM,
  passLine,
  QUIZ_MEDIAN_MS,
  THREE_STAR_ACCURACY,
  threeStarWpm,
  TWO_STAR_ACCURACY,
} from './scoring';
import type { SessionSummary } from './session';

type Outcome = Pick<
  SessionSummary,
  'firstTryCorrect' | 'targetChars' | 'accuracy' | 'medianMs' | 'wpm' | 'cpm'
>;

/** 速度只展示到已达到的十分位，避免四舍五入到三星线。 */
export function displayedSpeed(speed: number) {
  return Math.floor(speed * 10) / 10;
}

/** 英文小考在首次正确率达标后再看反应时间。 */
function needsFasterKeys(lesson: Lesson, run: Outcome) {
  return (
    lesson.kind === 'quiz' &&
    !lesson.ime &&
    run.accuracy >= passLine(lesson.unit) &&
    run.medianMs !== undefined &&
    run.medianMs > QUIZ_MEDIAN_MS
  );
}

/** 只提示当前最需要改善的一项，所有差距都相对本局，重试长度可变化。 */
export function lessonAdvice(lesson: Lesson, run: Outcome) {
  if (lesson.kind === 'guide') return;
  if (needsFasterKeys(lesson, run)) {
    return `准确率达标！按键反应中位数 ${Math.ceil(run.medianMs!) / 1000} 秒，小考要求不超过 ${QUIZ_MEDIAN_MS / 1000} 秒。`;
  }
  const pass = passLine(lesson.unit);
  if (run.accuracy < THREE_STAR_ACCURACY) {
    const [goal, label]: [number, string] =
      run.accuracy < pass
        ? [pass, '过关']
        : run.accuracy < TWO_STAR_ACCURACY
          ? [TWO_STAR_ACCURACY, '两星']
          : [THREE_STAR_ACCURACY, '三星'];
    // 先转成整数百分数再向上取整，避免整除时多算一个目标。
    const pct = Math.round(goal * 100);
    const missing = Math.ceil((run.targetChars * pct) / 100) - run.firstTryCorrect;
    return `这轮有 ${run.firstTryCorrect}/${run.targetChars} 个第一次按对，再多按对 ${missing} 个就达到${label}准确率 ${pct}%。`;
  }
  const target = lesson.ime ? IME_THREE_STAR_CPM : threeStarWpm(lesson.unit);
  const speed = lesson.ime ? run.cpm : run.wpm;
  if (speed < target) {
    const unit = lesson.ime ? '字/分' : '词/分';
    const gap = (target * 10 - Math.floor(speed * 10)) / 10;
    return `准确率已达三星！速度再快 ${gap} ${unit}，就能达到三星目标 ${target} ${unit}。`;
  }
}

export type QuickReview = {
  text: string;
  weak: string[];
  ime?: ImeWord[];
  slow?: boolean;
};

/** 逐词按真实上屏范围统计，重复词合并，保留词内音节与标点提示。 */
function missedWords(words: readonly ImeWord[], run: SessionSummary) {
  const counts = new Map<string, { word: ImeWord; count: number }>();
  let cursor = 0;
  for (const word of words) {
    const end = cursor + word.hanzi.length;
    const errors = run.observations.slice(cursor, end).filter((o) => o.err).length;
    if (errors) {
      const found = counts.get(word.hanzi) ?? { word, count: 0 };
      found.count += errors;
      counts.set(word.hanzi, found);
    }
    cursor = end;
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((item) => item.word);
}

/** 每组最多三个目标，选本轮错键或小考慢键，中文按词原样重练两遍。 */
export function buildQuickReview(
  lesson: Lesson,
  run: SessionSummary,
  words?: readonly ImeWord[],
): QuickReview | undefined {
  if (!run.complete || lesson.kind === 'guide') return;
  if (lesson.ime) {
    if (!words) return;
    const missed = missedWords(words, run);
    if (!missed.length) return;
    const ime = [...missed, ...missed];
    return { text: ime.map((w) => w.hanzi).join(''), weak: [], ime };
  }
  const slow = needsFasterKeys(lesson, run);
  const weak = Object.entries(run.perKey)
    .filter(([, stat]) => (slow ? (stat.medianMs ?? 0) > QUIZ_MEDIAN_MS : stat.err > 0))
    .sort(([, a], [, b]) => (slow ? b.medianMs! - a.medianMs! : b.err - a.err))
    .slice(0, 3)
    .map(([key]) => key);
  if (!weak.length) return;
  // 空格放在两个基准键中间，既能看清槽位，也避免首尾空格被断行吞掉。
  const text = weak.map((key) => (key === ' ' ? 'f j f' : roundTrip(key))).join(' ');
  return { text, weak, slow };
}
