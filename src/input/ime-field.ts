// 中文课只接收输入法已经上屏的文字。by AI.Coding
import type { ImeWord } from '../content/words';
import { plainShortcut, type ShortcutKey } from './keyboard';

/** 组合输入时把空格、数字、回车和 Esc 留给输入法面板。 */
export function imeLessonCommand(
  e: ShortcutKey,
  phase: 'ready' | 'run' | 'paused' | 'done',
  composing: boolean,
) {
  if (composing || !plainShortcut(e)) return;
  if (e.key === 'Escape') {
    if (phase === 'run') return 'pause';
    if (phase === 'ready') return 'back';
  }
  if ((phase === 'ready' || phase === 'paused') && (e.key === ' ' || e.key === 'Enter'))
    return 'start';
}

/** 按上屏后仍待输入的字裁剪拼音。素材没有逐字音节时，直接提示下一个字。 */
export function imeWordHint(word: ImeWord | undefined, offset: number) {
  if (!word || offset < 0 || offset >= word.hanzi.length) return;
  const remaining = word.hanzi.slice(offset);
  const next = remaining[0]!;
  const syllables = word.pinyin.trim().split(/\s+/);
  const pinyin = syllables.length === word.hanzi.length ? syllables.slice(offset).join('') : '';
  const prefix = word.hanzi.slice(0, offset);
  return {
    next,
    remaining,
    pinyin,
    correction: prefix
      ? `「${prefix}」已经打对了，现在选「${next}」`
      : `这个字不对，请选「${next}」`,
  };
}

/** 在提交或暂停时统一清空输入框中的组合状态。 */
export class ImeField {
  composing = false;

  clear(box?: { value: string }) {
    this.composing = false;
    if (box) box.value = '';
  }

  take(box: { value: string } | undefined, composing: boolean) {
    this.composing = composing;
    if (!box || this.composing) return '';
    const text = box.value;
    box.value = '';
    return text;
  }
}

export function preventTextTransfer(event: Event) {
  event.preventDefault();
}
