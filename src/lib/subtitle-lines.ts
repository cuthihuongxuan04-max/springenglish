import type { Reading } from "@/lib/subtitles";

// Tìm phụ đề trong mọi chữ đọc được trên hình. Bảng tên, logo, chữ trên đồ vật nằm lệch chỗ,
// khác cỡ, hoặc đứng yên suốt video, còn phụ đề thì luôn thẳng hàng và cùng một cỡ.

// Vị trí tính theo phần của chiều rộng và chiều cao hình
type Box = { left: number; right: number; top: number; bottom: number };
export type Word = Box & { text: string; confidence: number };
export type Line = Box & {
  text: string;
  confidence: number;
  // Chiều cao của chữ
  size: number;
};
export type Checked = Line & { known: number; strange: number };
type Anchor = "center" | "left";
export type Style = {
  anchor: Anchor;
  place: number;
  size: number;
  capitals: boolean;
  // Các hàng hay có phụ đề
  rows: number[];
  weight: number;
};

const MIN_CONFIDENCE = 60;
const SURE_CONFIDENCE = 85;
const PLACE_OFF = 0.03;
// Phụ đề không đứng yên lâu như logo
const LOGO_SECONDS = 12;

const tidy = (text: string) =>
  text
    .replace(/[|¦]/g, "I")
    .replace(/(^|\s)l(?=\s|')/g, "$1I")
    .replace(/(^|\s)l-(?=\p{Ll})/gu, "$1I ")
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/^[^\p{L}\p{N}"'(]+/u, "")
    .replace(/\s+/g, " ")
    // Dấu nháy và dấu chấm trên chữ i quá nhỏ nên hay bị mất: you re, someone s, 1s
    .replace(/(\p{L}) (s|t|re|ve|ll|d|m)(?![\p{L}\p{N}'])/gu, "$1'$2")
    .replace(/\b(we|you|they)[ijlft]+re\b/gi, "$1're")
    .replace(/(^|\s)1([snt])(?=\s|$)/g, "$1i$2")
    .replace(/^t's\b/, "It's")
    .replace(/(\s)t's\b/g, "$1it's")
    // Dấu nháy lẻ là vệt sáng cạnh chữ, trừ dấu nháy sở hữu sau s
    .replace(/^'(?=\p{Lu})/u, "")
    .replace(/(?<=[^sS\s])(?<!in)'(?=\s|$)/g, "")
    .trim();

const letters = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const wordCount = (text: string) => text.split(" ").length;

function middle(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

// Vệt sáng trong cảnh hay bị đọc thành vài ký tự rác ở hai đầu dòng
function isJunk({ text, confidence }: Word) {
  const plain = text.replace(/[^\p{L}\p{N}]/gu, "");
  if (!plain || confidence < 40) return true;
  if (plain.length > 2 || confidence >= 75) return false;
  return !/^(?:i|a|am|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|oh|on|or|so|to|up|us|we)$/i.test(
    plain,
  );
}

const isShouted = (text: string) =>
  /^[^\p{L}]*\p{Lu}{3,}[^\p{L}]*$/u.test(text);

// Một hàng đọc được có thể dính cả logo ở góc, nên tách ra ở khoảng trống rộng.
// shape là chiều rộng chia chiều cao hình.
export function splitRow(words: Word[], shape: number): Line[] {
  const real = words
    // Chữ I đứng một mình hay bị đọc thành gạch đứng
    .map((word) => (/^[|¦l]$/.test(word.text) ? { ...word, text: "I" } : word))
    .filter(({ text }) => /[\p{L}\p{N}]/u.test(text));
  const size = middle(
    real
      .filter(({ confidence }) => confidence >= MIN_CONFIDENCE)
      .map(({ top, bottom }) => bottom - top),
  );
  if (!size) return [];
  // Chữ hoa to hơn hẳn phần còn lại là chữ in trên cảnh, nằm sát phụ đề cũng phải tách ra
  const usual = real.filter(({ text }) => !isShouted(text));
  const tallest = Math.max(...usual.map(({ top, bottom }) => bottom - top));
  const isSign = (word: Word) =>
    usual.length >= 3 &&
    isShouted(word.text) &&
    word.bottom - word.top > tallest * 1.2;
  const parts: Word[][] = [];
  for (const word of real) {
    const height = word.bottom - word.top;
    // Chữ to hoặc nhỏ hẳn so với cả hàng là chữ khác, không thuộc dòng này
    if (height > size * 1.9 || height < size * 0.3) continue;
    const before = parts.at(-1)?.at(-1);
    if (
      before &&
      (word.left - before.right) * shape <= size * 1.1 &&
      isSign(before) === isSign(word)
    ) {
      parts.at(-1)!.push(word);
    } else {
      parts.push([word]);
    }
  }
  return parts.flatMap((part): Line[] => {
    const first = part.findIndex((word) => !isJunk(word));
    if (first < 0) return [];
    const kept = part.slice(
      first,
      part.findLastIndex((word) => !isJunk(word)) + 1,
    );
    const line = {
      text: tidy(kept.map(({ text }) => text).join(" ")),
      confidence:
        kept.reduce((sum, { confidence }) => sum + confidence, 0) / kept.length,
      left: kept[0].left,
      right: kept[kept.length - 1].right,
      top: Math.min(...kept.map(({ top }) => top)),
      bottom: Math.max(...kept.map(({ bottom }) => bottom)),
      size: middle(kept.map(({ top, bottom }) => bottom - top)),
    };
    return line.confidence >= MIN_CONFIDENCE && /\p{L}/u.test(line.text)
      ? [line]
      : [];
  });
}

const isKnown = ({ known, strange }: Checked) => known > strange;

// Bỏ dòng toàn từ lạ. Đọc rất rõ thì tạm giữ, vì từ điển của web không có đủ mọi từ.
export const looksEnglish = (line: Checked) =>
  isKnown(line) ||
  (line.confidence >= SURE_CONFIDENCE && /^[ -~]+$/.test(line.text));

const placeOf = (line: Line, anchor: Anchor) =>
  anchor === "left" ? line.left : (line.left + line.right) / 2;
const rowOf = ({ top, bottom }: Line) => (top + bottom) / 2;
const isCapitals = (text: string) => {
  const plain = text.replace(/[^\p{L}]/gu, "");
  return plain.length >= 4 && plain === plain.toUpperCase();
};

// Chữ đứng nguyên một chỗ quá lâu là logo hoặc tên kênh
function dropLogos<T extends Line>(shots: T[][], most: number): T[][] {
  const seen = new Map<string, number>();
  const key = (line: Line) =>
    `${letters(line.text)} ${Math.round(rowOf(line) * 25)}`;
  for (const line of shots.flat()) {
    seen.set(key(line), (seen.get(key(line)) ?? 0) + 1);
  }
  return shots.map((lines) =>
    lines.filter((line) => seen.get(key(line))! <= most),
  );
}

// exact: phải nằm đúng chỗ và đúng cỡ hơn nữa
function fits(line: Line, style: Style, exact = false) {
  const ratio = line.size / style.size;
  const off = Math.abs(placeOf(line, style.anchor) - style.place);
  return exact
    ? off <= PLACE_OFF / 2 && ratio > 0.75 && ratio < 1.3
    : off <= PLACE_OFF && ratio > 0.62 && ratio < 1.5;
}

// Tìm nhóm chữ thẳng hàng, cùng cỡ và có nhiều lời nhất: đó là phụ đề
// most: chữ có mặt trong nhiều hình hơn mức này là logo
export function learnStyle(shots: Line[][], most: number): Style | null {
  const lines = dropLogos(shots, most).flat();
  const weightOf = (line: Line) => wordCount(line.text) * line.confidence;
  let best: { style: Style; members: Line[] } | undefined;
  for (const anchor of ["center", "left"] as const) {
    for (const seed of lines) {
      const style: Style = {
        anchor,
        place: placeOf(seed, anchor),
        size: seed.size,
        capitals: false,
        rows: [],
        weight: 0,
      };
      const members = lines.filter((line) => fits(line, style));
      style.weight = members.reduce((sum, line) => sum + weightOf(line), 0);
      // Phụ đề thường ở giữa hình, nên chỉ chọn kiểu canh trái khi hơn hẳn
      const fair = (item: Style) =>
        item.weight * (item.anchor === "left" ? 0.7 : 1);
      if (!best || fair(style) > fair(best.style)) best = { style, members };
    }
  }
  if (!best) return null;
  const { style, members } = best;
  style.place = middle(members.map((line) => placeOf(line, style.anchor)));
  style.size = middle(members.map(({ size }) => size));
  const share = (list: Line[]) =>
    list.reduce((sum, line) => sum + weightOf(line), 0);
  style.capitals =
    share(members.filter(({ text }) => isCapitals(text))) >
    share(members) * 0.5;
  style.rows = members.map(rowOf);
  return style;
}

const atUsualRow = (line: Line, { rows, size }: Style) =>
  rows.filter((row) => Math.abs(row - rowOf(line)) < size * 0.6).length >= 4;

// Lấy phụ đề của từng hình. step là số giây giữa hai hình.
export function pickSubtitles(
  shots: Checked[][],
  step: number,
): { readings: Reading[]; style: Style | null } {
  const most = LOGO_SECONDS / step;
  const moving = dropLogos(shots, most);
  const style = learnStyle(shots, most);
  const readings = moving.map((lines, index) =>
    toReading(lines, style, index * step),
  );
  return { readings, style };
}

// Dấu ngoặc kép lẻ thường là vệt sáng bị đọc nhầm
const dropOddQuotes = (text: string) =>
  text.split('"').length % 2 === 0 ? text.replaceAll('"', "") : text;

export function toReading(
  lines: Checked[],
  style: Style | null,
  time: number,
): Reading {
  const own = !style
    ? []
    : lines
        .filter(
          (line) =>
            // Có nhiều từ lạ thì chỉ tin khi nằm đúng chỗ phụ đề
            fits(line, style, !isKnown(line)) &&
            // Phụ đề viết thường thì dòng toàn chữ hoa là bảng tên hoặc tiêu đề
            (style.capitals || !isCapitals(line.text)) &&
            atUsualRow(line, style),
        )
        .sort((a, b) => rowOf(a) - rowOf(b));
  // Các dòng của một phụ đề nằm sát nhau. Có nhiều cụm thì lấy cụm nhiều chữ nhất.
  const blocks: Checked[][] = [];
  for (const line of own) {
    const before = blocks.at(-1)?.at(-1);
    if (before && rowOf(line) - rowOf(before) < style!.size * 2.6) {
      blocks.at(-1)!.push(line);
    } else {
      blocks.push([line]);
    }
  }
  const total = (block: Checked[]) =>
    block.reduce((sum, { text }) => sum + wordCount(text), 0);
  const block = blocks.toSorted((a, b) => total(b) - total(a))[0] ?? [];
  return {
    time,
    text: dropOddQuotes(block.map(({ text }) => text).join(" ")),
    strange: block.reduce((sum, { strange }) => sum + strange, 0),
    confidence:
      block.reduce(
        (sum, { text, confidence }) => sum + wordCount(text) * confidence,
        0,
      ) / Math.max(1, total(block)),
  };
}
