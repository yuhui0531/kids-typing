// 英文课和中文课共用的即时反馈，消费 Session 事件。by AI.Coding
import { untrack } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { COMBO_TIERS, shouldCelebrateCombo, type ComboEvent } from '../engine/combo';
import { lessonBests } from '../engine/metrics';
import type { Session } from '../engine/session';
import { app } from './state.svelte';

export const [[FRENZY], [STAR_TRAIL], [SPARK]] = COMBO_TIERS;
export const VISIBLE_COMBO = 5;
const TIER_NAMES: Partial<Record<number, string>> = {
  [SPARK]: '小火花！',
  [STAR_TRAIL]: '星光闪闪！',
  [FRENZY]: '狂热模式！',
  100: '百连超级王！',
};

/** 开局固定影子的历史最高分用时，练习期间同步不会替换参照。 */
export function practiceShadowMs(lessonId?: string): number {
  return untrack(() =>
    lessonId
      ? (lessonBests(app.scoredLessons, lessonId).get(app.profile?.id ?? '')?.activeMs ?? 0)
      : 0,
  );
}

/** 能量条按 25～50 连填充，进入狂热模式后保持满格。 */
const energyAt = (combo: number) => Math.min(1, (combo - STAR_TRAIL) / (FRENZY - STAR_TRAIL));

export class PracticeFeedback {
  combo = $state(0);
  shields = $state(0);
  shield = $state<{ change: -1 | 1 }>();
  points = $state(0);
  hit = $state(0);
  wave = $state(0);
  confetti = $state(0);
  award = $state<{ name: string; bonus: number }>();
  note = $state<'broken' | 'ahead'>();
  slowFrom = $state<number>();
  mascotLine = $derived(
    this.note === 'broken' ? '差一点！' : this.note === 'ahead' ? '超过影子啦！' : '',
  );
  animated = $derived(app.profile?.settings.animations !== false && !prefersReducedMotion.current);
  energy = $derived.by(() => {
    const before = this.slowFrom;
    // 触发超时时先把原有能量按连击损失的比例缩短，再回到当前档位。
    if (before !== undefined && before >= STAR_TRAIL)
      return energyAt(before) * (this.combo / before);
    return this.combo >= STAR_TRAIL ? energyAt(this.combo) : undefined;
  });

  private wasBehind = false;
  private overtook = false;
  private awardTimer?: ReturnType<typeof setTimeout>;
  private noteTimer?: ReturnType<typeof setTimeout>;
  private slowTimer?: ReturnType<typeof setTimeout>;
  private shieldTimer?: ReturnType<typeof setTimeout>;

  constructor(readonly shadowMs = 0) {}

  /** 练习页离开时取消所有反馈计时器。 */
  dispose() {
    clearTimeout(this.awardTimer);
    clearTimeout(this.noteTimer);
    clearTimeout(this.slowTimer);
    clearTimeout(this.shieldTimer);
  }

  /** 局中重来时清空连击、护盾与短提示，保留影子参照用时。 */
  reset() {
    this.dispose();
    this.combo = 0;
    this.shields = 0;
    this.shield = undefined;
    this.points = 0;
    this.hit = 0;
    this.wave = 0;
    this.confetti = 0;
    this.award = undefined;
    this.note = undefined;
    this.slowFrom = undefined;
    this.wasBehind = false;
    this.overtook = false;
  }

  /** 连击特效取自已处理的计分事件，中文仅在词末得分。 */
  update(event: ComboEvent) {
    const previous = this.combo;
    this.combo = event.combo;
    this.shields = event.shields;
    if (event.shieldChange) {
      this.shield = { change: event.shieldChange };
      clearTimeout(this.shieldTimer);
      this.shieldTimer = setTimeout(() => (this.shield = undefined), 450);
    }
    if (event.charScore > 0) {
      this.hit++;
      this.points = event.charScore;
      if (event.combo >= SPARK && event.combo % 5 === 0) this.wave++;
      if (event.combo >= FRENZY && shouldCelebrateCombo(event)) this.confetti++;
    } else if (event.broken) {
      this.points = 0;
    }
    const tier =
      event.milestone ?? [SPARK, STAR_TRAIL, FRENZY].find((n) => previous < n && event.combo >= n);
    const name = tier === undefined ? undefined : TIER_NAMES[tier];
    if (name) {
      this.award = { name, bonus: event.milestoneBonus };
      clearTimeout(this.awardTimer);
      this.awardTimer = setTimeout(() => (this.award = undefined), 1300);
    }
    if (event.timedOut && previous >= VISIBLE_COMBO) {
      // 超过影子和超时可以出现在同一次按键，两处提示各自保留。
      this.slowFrom = previous;
      clearTimeout(this.slowTimer);
      this.slowTimer = setTimeout(() => (this.slowFrom = undefined), 1400);
    } else if (event.broken || (event.charScore > 0 && !event.timedOut)) {
      clearTimeout(this.slowTimer);
      this.slowFrom = undefined;
      if (event.broken && previous >= VISIBLE_COMBO) this.showNote('broken');
    }
  }

  /** 从首次有效按键起算，用 Session 扣除暂停后的时间比较。 */
  checkShadow(session: Session, now: number) {
    if (this.shadowMs <= 0 || this.overtook) return;
    const elapsed = session.activeMs(now);
    if (elapsed <= 0) return;
    if (session.cursor / session.target.length <= Math.min(1, elapsed / this.shadowMs)) {
      this.wasBehind = true;
      return;
    }
    if (!this.wasBehind) return;
    this.overtook = true;
    this.showNote('ahead');
  }

  /** 短提示为独立状态，后续普通按键不会立刻抹掉。 */
  private showNote(note: NonNullable<PracticeFeedback['note']>) {
    this.note = note;
    clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => (this.note = undefined), 1400);
  }
}
