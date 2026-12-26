// 家长卡包草稿与逐行解析。by AI.Coding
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

/** 草稿只留在家长页，换页签不清空，离开家长区即释放。 */
export interface PackDraft {
  title: string;
  raw: string;
  mode: 'auto' | CardMode;
  removed: Record<string, boolean>;
  originals: Record<string, CustomCardRaw>;
  copied: boolean;
  saving: boolean;
  notice: string;
  error: string;
}

/** 创建独立空稿，不在不同家庭之间共用对象。 */
export function newPackDraft(): PackDraft {
  return {
    title: '',
    raw: '',
    mode: 'auto',
    removed: {},
    originals: {},
    copied: false,
    saving: false,
    notice: '',
    error: '',
  };
}

export const SAMPLES = {
  en: {
    title: '本周英语单词',
    raw: 'apple 苹果\nbanana 香蕉\nlibrary 图书馆\ncompass 指南针\nplanet 行星',
  },
  poetry: {
    title: '本周背诵古诗',
    raw: '床前明月光，疑是地上霜。\n春眠不觉晓，处处闻啼鸟。\n白日依山尽，黄河入海流。\n欲穷千里目，更上一层楼。',
  },
  words: {
    title: '语文生词听写',
    raw: '春暖花开、鸟语花香、山清水秀、专心致志、坚持不懈',
  },
};

/** 另存新包。保留未编辑行的原题与提示，避免题目内的标点被当成分隔符。 */
export function copyPack(pack: CustomPackJson): PackDraft {
  const draft = newPackDraft();
  draft.title = pack.title.slice(0, 75) + '（副本）';
  draft.mode = pack.mode ?? 'auto';
  draft.copied = true;
  draft.raw = pack.cards
    .map((item) => {
      const card = typeof item === 'string' ? { q: '请打出：' + item, a: item } : item;
      const line = card.q + '\t' + card.a;
      draft.originals[line] = { ...card };
      return line;
    })
    .join('\n');
  return draft;
}

export const CUSTOM_MAX_CARDS = 60;
const HAS_HANZI = /[\u4e00-\u9fff]/;
const LEADING_NUMBER = /^\d+(?:\.(?!\d)|[、)\]])\s*/;
const ONLY_ASCII_WORD = /^[a-zA-Z][a-zA-Z0-9\s'-]{0,39}$/;

/** 识别一行粘贴文本，长度校验由上层统一处理，保留完整原文供修改。 */
function parseLine(trimmed: string): CustomCardRaw | null {
  if (!trimmed) return null;
  const sepMatch = trimmed.match(/^(.*?)\s*(?:\||｜|\t|=|——|--|：|:(?!\d))\s*(.*)$/);
  if (sepMatch) {
    const left = sepMatch[1]!.trim();
    const right = sepMatch[2]!.trim();
    if (!left || !right) return null;
    if (ONLY_ASCII_WORD.test(left) && HAS_HANZI.test(right)) return { q: right, a: left };
    return { q: left, a: right };
  }

  // 英文在前、中文在前两种单词表。
  const enFirst = trimmed.match(/^([a-zA-Z][a-zA-Z '-]{0,39})\s+([\u4e00-\u9fff].*)$/);
  if (enFirst) return { q: enFirst[2]!.trim(), a: enFirst[1]!.trim() };
  const zhFirst = trimmed.match(/^(.+?)\s+([a-zA-Z][a-zA-Z '-]{0,39})$/);
  if (zhFirst && HAS_HANZI.test(zhFirst[1]!))
    return { q: zhFirst[1]!.trim(), a: zhFirst[2]!.trim() };

  // 上句、下句或单独的抄写卡。
  const cleanPunct = trimmed.replace(/[。！？.!?]+$/, '');
  const couplet = cleanPunct.match(/^(.{3,20})[，,；;]\s*(.{3,20})$/);
  if (couplet && HAS_HANZI.test(couplet[1]!) && HAS_HANZI.test(couplet[2]!)) {
    return { q: couplet[1]!.trim(), a: couplet[2]!.trim() };
  }
  return { q: '请打出：' + cleanPunct, a: cleanPunct };
}

/** 根据卡片答案自动推断卡包模式。 */
export function inferPackMode(cards: readonly CustomCardRaw[]): CardMode {
  if (cards.length > 0 && cards.every((c) => /^(y|n|对|错)$/i.test(c.a.trim()))) return 'tf';
  if (cards.some((c) => HAS_HANZI.test(c.a))) return 'zh';
  return 'en';
}

export type PackIssue = {
  line: number;
  type: 'invalid' | 'duplicate' | 'overflow';
  message: string;
};

/** 每张预览卡和每条诊断都指向原始行，空行不折叠，超限或重复不静默丢弃。 */
export function inspectCards(draft: PackDraft, maxCards = CUSTOM_MAX_CARDS) {
  const rows: { line: number; card: CustomCardRaw; key: string }[] = [];
  const issues: PackIssue[] = [];
  const seen = new Map<string, number>();
  const copied = Object.keys(draft.originals).length > 0;
  let excluded = 0;

  /** 先排除手工移除项，再计剩余容量，允许第 61 张补位。 */
  function add(card: CustomCardRaw | null, line: number) {
    if (!card?.q || !card.a || card.q.length > 120 || card.a.length > 40) {
      const message =
        !card?.q || !card.a
          ? '请补全题目和答案'
          : card.a.length > 40
            ? '答案超过 40 字，请缩短或拆行'
            : '题目超过 120 字，请缩短';
      issues.push({ line, type: 'invalid', message });
      return;
    }
    const key = card.q + '\0' + card.a;
    if (draft.removed[key]) {
      excluded++;
    } else if (seen.has(key)) {
      issues.push({
        line,
        type: 'duplicate',
        message: '与第 ' + seen.get(key) + ' 行重复，已合并',
      });
    } else if (rows.length >= maxCards) {
      issues.push({
        line,
        type: 'overflow',
        message: '超出 ' + maxCards + ' 张上限，请分包或移除其他卡片',
      });
    } else {
      seen.set(key, line);
      rows.push({ line, card, key });
    }
  }

  for (const [i, raw] of draft.raw.split(/\r\n?|\n/).entries()) {
    if (!raw.trim()) continue;
    if (Object.hasOwn(draft.originals, raw)) {
      add(draft.originals[raw]!, i + 1);
      continue;
    }
    // 副本按「题目 Tab 答案」编辑，题目中的编号、冒号和英文不再触发粘贴推断。
    const separator = raw.lastIndexOf('\t');
    if (copied && separator >= 0) {
      add({ q: raw.slice(0, separator).trim(), a: raw.slice(separator + 1).trim() }, i + 1);
      continue;
    }
    const line = raw.trim().replace(LEADING_NUMBER, '');
    if (
      !/[|｜\t=：:]/.test(line) &&
      (line.split(/[、，,]/).filter((s) => s.trim()).length >= 3 ||
        (/^[a-zA-Z\s'-]+$/.test(line) && line.split(/\s+/).length >= 3))
    ) {
      const tokens = /[、，,]/.test(line) ? line.split(/[、，,]/) : line.split(/\s+/);
      for (const token of tokens) {
        const t = token.trim().replace(/[。！？.!?]+$/, '');
        if (t) add({ q: '请打出：' + t, a: t }, i + 1);
      }
    } else {
      add(parseLine(line), i + 1);
    }
  }
  return { rows, issues, excluded };
}

/** 保留旧的纯卡片接口，编辑器从同一次解析中额外读取问题清单。 */
export function parsePastedCards(raw: string, maxCards = CUSTOM_MAX_CARDS): CustomCardRaw[] {
  return inspectCards({ ...newPackDraft(), raw }, maxCards).rows.map((row) => row.card);
}
