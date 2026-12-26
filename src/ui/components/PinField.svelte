<!-- 家长 PIN 默认遮罩。仅按住查看，松开、失焦或取消操作都重新隐藏。by AI.Coding -->
<script lang="ts">
  let {
    value = $bindable(''),
    input = $bindable(),
    label = '家长 PIN',
    placeholder = '4 位数字',
    disabled = false,
    initialFocus = false,
    compact = false,
  }: {
    value: string;
    input?: HTMLInputElement;
    label?: string;
    placeholder?: string;
    disabled?: boolean;
    initialFocus?: boolean;
    compact?: boolean;
  } = $props();
  let reveal = $state(false);

  /** 页面初次打开时只按调用方要求聚焦，避免响应式更新抢走输入焦点。 */
  function mount(node: HTMLInputElement) {
    if (initialFocus) node.focus({ preventScroll: true });
  }
  /** 防止指针移到窗口外、松开鼠标后仍然看到明文。 */
  function hide() {
    reveal = false;
  }
</script>

<svelte:window onblur={hide} onpointerup={hide} onpointercancel={hide} />
<div class="pin-field" class:compact>
  <input
    class="cap pin"
    bind:this={input}
    type={reveal ? 'text' : 'password'}
    aria-label={label}
    inputmode="numeric"
    maxlength="4"
    autocomplete="off"
    {placeholder}
    {disabled}
    bind:value
    use:mount
  />
  <button
    type="button"
    aria-label="按住查看 PIN"
    title="按住查看 PIN"
    {disabled}
    onpointerdown={(e) => {
      if (e.button === 0) reveal = true;
    }}
    onpointerleave={hide}
    onblur={hide}
    onkeydown={(e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        reveal = true;
      }
    }}
    onkeyup={hide}
  >
    按住看
  </button>
</div>

<style>
  .pin-field {
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: 100%;
  }
  .pin-field input {
    min-width: 0;
    flex: 1;
    width: 210px;
  }
  .compact input {
    width: 142px;
    height: 50px;
    padding: 8px 0 8px 8px;
    font-size: 21px;
    letter-spacing: 6px;
  }
  .compact input::placeholder {
    font-size: 16px;
    letter-spacing: 2px;
  }
  .pin-field button {
    flex: none;
    color: var(--ink-soft);
    background: transparent;
    border: 0;
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 4px;
    padding: 8px 2px;
    font-size: 14px;
    touch-action: none;
  }
  button:focus-visible {
    outline: 3px solid var(--index);
    border-radius: 8px;
  }
</style>
