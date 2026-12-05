// 家长粘贴文本一键解析为知识卡包（支持问答、英文单词表、诗句/课文、生词表）。
import type { CardMode } from '../../content/packs/cards';

export interface CustomCardRaw {
  q: string;
  a: string;
  hint?: string;
}

export interface CustomPackJson {
  title: string;
  mode?: CardMode;
  cards: (string | CustomCardRaw)[];
}

export const CUSTOM_MAX_CARDS = 60;
const HAS_HANZI = /[\u4e00-\u9fff]/;
const LEADING_NUMBER = /^\d+(?:\.(?!\d)|[、)\]])\s*/;
const ONLY_ASCII_WORD = /^[a-zA-Z][a-zA-Z0-9\s'-]{0,39}$/;

function clip(s: string, max: number) {
  return s.trim().slice(0, max);
}

/** 识别一行粘贴文本为 { q, a } 卡片。 */
function parseLine(line: string): CustomCardRaw | null {
  const trimmed = line.trim().replace(LEADING_NUMBER, '').trim();
  if (!trimmed) return null;

  // 1. 显式分隔符：|、Tab、=、—、–、中文/英文冒号（排除时间如 7:30）
  const sepMatch = trimmed.match(/^(.+?)\s*(?:\||｜|\t|=|——|--|：|:(?!\d))\s*(.+)$/);
  if (sepMatch) {
    const left = clip(sepMatch[1]!, 120);
    const right = clip(sepMatch[2]!, 40);
    if (!left || !right) return null;
    // 如果左边是纯英文词、右边是中文释义（常见单词表格式 "apple: 苹果"），翻转成问中文、打英文！
    if (ONLY_ASCII_WORD.test(left) && HAS_HANZI.test(right) && left.length <= 40) {
      return { q: clip(right, 120), a: left };
    }
    return { q: left, a: right };
  }

  // 2. 常见空格分隔英文单词表："apple 苹果" 或 "苹果 apple"
  const enFirst = trimmed.match(/^([a-zA-Z][a-zA-Z '-]{0,39})\s+([\u4e00-\u9fff].*)$/);
  if (enFirst && HAS_HANZI.test(enFirst[2]!)) {
    return { q: clip(enFirst[2]!, 120), a: clip(enFirst[1]!, 40) };
  }
  const zhFirst = trimmed.match(/^(.+?)\s+([a-zA-Z][a-zA-Z '-]{0,39})$/);
  if (zhFirst && HAS_HANZI.test(zhFirst[1]!)) {
    return { q: clip(zhFirst[1]!, 120), a: clip(zhFirst[2]!, 40) };
  }

  // 3. 对偶/古诗句（用逗号/分号隔开的两句）："床前明月光，疑是地上霜。"
  const cleanPunct = trimmed.replace(/[。！？.!?]+$/, '');
  const couplet = cleanPunct.match(/^(.{3,20})[，,；;]\s*(.{3,20})$/);
  if (couplet && HAS_HANZI.test(couplet[1]!) && HAS_HANZI.test(couplet[2]!)) {
    return { q: clip(couplet[1]!, 120), a: clip(couplet[2]!, 40) };
  }

  // 4. 普通生词/单句抄写卡
  if (cleanPunct.length <= 40) {
    return { q: `请打出：${cleanPunct}`, a: cleanPunct };
  }
  return null;
}

/** 根据卡片答案自动推断卡包模式（en / zh / tf）。 */
export function inferPackMode(cards: readonly CustomCardRaw[]): CardMode {
  if (cards.length > 0 && cards.every((c) => /^(y|n|对|错)$/i.test(c.a.trim()))) return 'tf';
  if (cards.some((c) => HAS_HANZI.test(c.a))) return 'zh';
  return 'en';
}

/**
 * 将家长粘贴的多行课文、生词或单词表解析为结构化卡片列表。
 * 支持：
 * - 每行 `题目 | 答案` / `英文 中文` / `上句，下句`
 * - 单行用顿号/逗号分隔的一串生词（如「苹果、香蕉、西瓜」）
 */
export function parsePastedCards(rawText: string, maxCards = CUSTOM_MAX_CARDS): CustomCardRaw[] {
  const text = rawText.replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const out: CustomCardRaw[] = [];
  const seen = new Set<string>();
  const push = (card: CustomCardRaw | null) => {
    if (!card || out.length >= maxCards) return;
    const q = clip(card.q, 120);
    const a = clip(card.a, 40);
    if (!q || !a) return;
    const key = `${q}\0${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(card.hint ? { q, a, hint: clip(card.hint, 80) } : { q, a });
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(LEADING_NUMBER, '');
    // 若单行不含显式问答分隔符，但包含 2 个及以上顿号/空格/逗号分隔短词，按生词表拆分
    if (
      !/[|｜\t=：:]/.test(line) &&
      (line.split(/[、，,]/).filter((s) => s.trim()).length >= 3 ||
        (/^[a-zA-Z\s'-]+$/.test(line) && line.split(/\s+/).length >= 3))
    ) {
      const tokens =
        line.includes('、') || /[，,]/.test(line) ? line.split(/[、，,]/) : line.split(/\s+/);
      for (const token of tokens) {
        const t = clip(token.replace(/[。！？.!?]+$/, ''), 40);
        if (t) push({ q: `请打出：${t}`, a: t });
      }
      continue;
    }
    push(parseLine(line));
  }
  return out;
}
