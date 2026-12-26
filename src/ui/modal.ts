// 模态层共用焦点管理，浏览器负责背景隔离，键盘导航只在当前层循环。by AI.Coding
const controls =
  'button, input, textarea, select, summary, a[href], [tabindex], [contenteditable="true"]';

/** 打开原生弹窗，可通过 data-modal-focus 指定默认操作。 */
export function modalFocus(dialog: HTMLDialogElement) {
  const opener = document.activeElement;
  const parent = opener?.closest<HTMLDialogElement>('dialog[open]');
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-modal-focus]')?.focus({ preventScroll: true });

  /** 保留原生 cancel 与输入法退出，拦住父页面的 Esc 和跨界 Tab。 */
  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (event.repeat || event.isComposing || event.keyCode === 229) event.preventDefault();
      return;
    }
    if (event.key !== 'Tab' || event.defaultPrevented || event.isComposing) return;
    const items = [...dialog.querySelectorAll<HTMLElement>(controls)].filter(
      (item) =>
        item.tabIndex >= 0 &&
        !item.matches(':disabled') &&
        !item.closest('[inert]') &&
        item.getClientRects().length > 0,
    );
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (active === dialog || active === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  dialog.addEventListener('keydown', onKey);
  return {
    destroy() {
      dialog.removeEventListener('keydown', onKey);
      dialog.close();
      // 弹窗和打开它的按钮可能一起卸载，此时只回到还在页面中的控件。
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body)
        opener.focus({ preventScroll: true });
      if (document.activeElement !== document.body) return;
      // 确认操作可能移除原按钮。先回到外层弹窗，所有弹窗都已关闭才回到页面。
      const outer =
        parent?.isConnected && parent.open ? parent : document.querySelector('dialog[open]');
      const fallback = outer
        ? outer.querySelector<HTMLElement>('button:enabled')
        : document.querySelector<HTMLElement>('.screen.on header h1[tabindex]');
      fallback?.focus({ preventScroll: true });
    },
  };
}
