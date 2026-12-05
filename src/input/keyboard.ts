// 把 window 上的 keydown 统一转成 KeyInput（design.md 3.3）。英文课不聚焦任何可编辑元素。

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

export function shouldPreventDefault(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>) {
  return !e.ctrlKey && !e.metaKey && PREVENT.has(e.key);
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

/** 编辑控件和输入法自己处理这些按键。 */
export function editableKey(
  e: Pick<KeyboardEvent, 'isComposing' | 'target'>,
  focused?: Element | null,
) {
  const editable = (node: EventTarget | null | undefined) =>
    node instanceof Element &&
    (node.matches('input, textarea') || (node instanceof HTMLElement && node.isContentEditable));
  return e.isComposing || editable(e.target) || editable(focused);
}

/** 挂到 window 上；返回卸载函数 */
export function attachKeyboard(
  onInput: (i: KeyInput) => void,
  opts: {
    capsMatters?: boolean | (() => boolean);
    onPhysicalKey?: (code: string) => void;
    /** 供双手动画、开局和指法观察读取物理松键。 */
    onPhysicalKeyUp?: (code: string, t: number) => void;
  } = {},
): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || editableKey(e, document.activeElement)) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    if (shouldPreventDefault(e)) e.preventDefault();
    const capsMatters =
      typeof opts.capsMatters === 'function' ? opts.capsMatters() : opts.capsMatters;
    const i = classify(e, capsMatters);
    // 指法演示也接收修饰键，课程计分继续使用过滤后的输入。
    if (!e.repeat && i?.type !== 'ime' && i?.type !== 'layout') opts.onPhysicalKey?.(e.code);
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
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('fullscreenchange', onFs);
  return () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('fullscreenchange', onFs);
  };
}
