// 中文课只接收输入法已经上屏的文字。by AI.Coding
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
