// 把 window 上的 keydown 统一转成 KeyInput（design.md 3.3）。英文课不聚焦任何可编辑元素。by AI.Coding

import { onWindowInactive } from '../desktop';

export type PauseReason = 'blur' | 'hidden' | 'fullscreen';

export type KeyInput =
  | { type: 'key'; key: string; code: string; t: number; shiftKey: boolean }
  /** 输入法拦截：isComposing / Process / 229 */
  | { type: 'ime' }
  /** 死键或无法识别：键盘布局可能不是美式，跳过这次判定 */
  | { type: 'layout' }
  /** Caps Lock 开着（本课不需要大写）：暂停提示，不算错 */
  | { type: 'caps' }
  | { type: 'pause'; reason: PauseReason };

export type KeyEventLike = Pick<
  KeyboardEvent,
  | 'key'
  | 'code'
  | 'isComposing'
  | 'keyCode'
  | 'repeat'
  | 'ctrlKey'
  | 'metaKey'
  | 'altKey'
  | 'shiftKey'
  | 'timeStamp'
  | 'getModifierState'
>;

/** 打字时避免触发滚动、后退和快速查找。Tab 保留焦点导航。 */
const PREVENT = new Set([' ', 'Backspace', "'", '/']);
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'OS', 'Fn']);

/** 弹层出现后将焦点放在该层可操作的控件上。 */
export function focusControl(node: HTMLElement) {
  node.focus({ preventScroll: true });
}

/** 只处理浏览器会滚动或查找的单键，不截获系统组合键。 */
export function shouldPreventDefault(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'> & { altKey?: boolean },
) {
  return !e.ctrlKey && !e.metaKey && !e.altKey && PREVENT.has(e.key);
}

export type ShortcutKey = Pick<
  KeyboardEvent,
  | 'key'
  | 'keyCode'
  | 'isComposing'
  | 'repeat'
  | 'defaultPrevented'
  | 'ctrlKey'
  | 'metaKey'
  | 'altKey'
>;

/** 系统快捷键、输入法和重复事件不交给页面导航。中文课另行判断输入框内的 Esc。 */
export function plainShortcut(e: ShortcutKey): boolean {
  return (
    !e.defaultPrevented &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.repeat &&
    !e.isComposing &&
    e.key !== 'Process' &&
    e.keyCode !== 229
  );
}

/** 仅用于页面级快捷键。弹窗打开时，键盘操作都由顶层负责。 */
export function canUseShortcut(e: KeyboardEvent): boolean {
  return (
    plainShortcut(e) &&
    !editableKey(e, document.activeElement) &&
    !document.querySelector('dialog[open], [aria-modal="true"]:not(dialog)')
  );
}

/** 返回 null 表示忽略这次按键 */
export function classify(e: KeyEventLike, capsMatters = true): KeyInput | null {
  if (e.isComposing || e.key === 'Process' || e.keyCode === 229) return { type: 'ime' };
  if (e.repeat) return null;
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === 'Tab') return null;
  if (e.key === 'Dead' || e.key === 'Unidentified') return { type: 'layout' };
  if (MODIFIERS.has(e.key))
    return e.key === 'CapsLock' && capsMatters && capsOn(e) ? { type: 'caps' } : null;
  // Escape 在大写锁定时也可以暂停或切换开局方式。
  if (e.key !== 'Escape' && capsMatters && capsOn(e)) return { type: 'caps' };
  if (e.key.length !== 1 && !['Backspace', 'Enter', 'Escape'].includes(e.key)) return null;
  return { type: 'key', key: e.key, code: e.code, t: e.timeStamp, shiftKey: e.shiftKey };
}

function capsOn(e: Pick<KeyboardEvent, 'getModifierState'>): boolean {
  return typeof e.getModifierState === 'function' && e.getModifierState('CapsLock');
}

/** 区分真实编辑区和无输入框的英文题面，后者需要知道输入法正在组词。 */
function editableControl(node: EventTarget | null | undefined) {
  return (
    node instanceof Element &&
    (node.matches('input, textarea, select') ||
      (node instanceof HTMLElement && node.isContentEditable))
  );
}

/** 编辑控件和输入法自己处理这些按键。 */
export function editableKey(
  e: Pick<KeyboardEvent, 'isComposing' | 'target'>,
  focused?: Element | null,
) {
  return e.isComposing || editableControl(e.target) || editableControl(focused);
}

/** 挂到 window 上；返回卸载函数 */
export function attachKeyboard(
  onInput: (i: KeyInput) => void,
  opts: {
    capsMatters?: boolean | (() => boolean);
    /** 只有正在接收答案的正课才接管普通字符。 */
    answerTarget?: () => HTMLElement | undefined;
    onPhysicalKey?: (code: string) => void;
    /** 供双手动画、开局和指法观察读取物理松键。 */
    onPhysicalKeyUp?: (code: string, t: number) => void;
  } = {},
): () => void {
  /** 按钮保留空格和回车。恢复打字时先回焦，后续空格自然归入答案。 */
  const onKey = (e: KeyboardEvent) => {
    const focused = document.activeElement;
    if (
      e.defaultPrevented ||
      editableControl(e.target) ||
      editableControl(focused) ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    const target = opts.answerTarget?.();
    // 输入法窗口里的按键仍交给原生候选区，英文题面只接收暂停提示。
    if (e.isComposing && !target) return;
    const capsMatters =
      typeof opts.capsMatters === 'function' ? opts.capsMatters() : opts.capsMatters;
    const i = classify(e, capsMatters);
    if (i?.type === 'ime') {
      if (!e.repeat) onInput(i);
      return;
    }
    if (
      (e.key === ' ' || e.key === 'Enter') &&
      (e.target instanceof HTMLButtonElement || focused instanceof HTMLButtonElement)
    )
      return;
    if (target && i?.type === 'key' && i.key.length === 1) {
      // 不抢占弹层焦点，不让已用于答题的字符继续触发页面查找。
      if (focused && focused !== document.body && focused !== target && !target.contains(focused))
        return;
      if (focused !== target) focusControl(target);
      e.preventDefault();
      e.stopPropagation();
    } else if (target && i?.type === 'key' && i.key === 'Escape') {
      // 打开暂停框的这次 Esc 只暂停，不能同时触发原生 dialog 的关闭操作。
      e.preventDefault();
    } else if (shouldPreventDefault(e)) {
      e.preventDefault();
    }
    // 指法演示也接收修饰键，课程计分继续使用过滤后的输入。
    if (!e.repeat && i?.type !== 'layout') opts.onPhysicalKey?.(e.code);
    if (i) onInput(i);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (!editableKey(e, document.activeElement)) opts.onPhysicalKeyUp?.(e.code, e.timeStamp);
  };
  const onBlur = () => onInput({ type: 'pause', reason: 'blur' });
  const onVis = () => {
    if (document.visibilityState === 'hidden') onInput({ type: 'pause', reason: 'hidden' });
  };
  const onFs = () => {
    if (!document.fullscreenElement) onInput({ type: 'pause', reason: 'fullscreen' });
  };
  // 只有正课要在网页快捷搜索之前取得答题字符，其他活动保留原来的冒泡顺序。
  const capture = !!opts.answerTarget;
  window.addEventListener('keydown', onKey, capture);
  window.addEventListener('keyup', onKeyUp);
  const detachInactive = onWindowInactive(onBlur);
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('fullscreenchange', onFs);
  return () => {
    window.removeEventListener('keydown', onKey, capture);
    window.removeEventListener('keyup', onKeyUp);
    detachInactive();
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('fullscreenchange', onFs);
  };
}
