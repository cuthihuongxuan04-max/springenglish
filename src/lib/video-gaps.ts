import type { KeyItem } from "@/lib/answer-key";
import { commonWords, WORD } from "@/lib/guide";
import type { Sentence } from "@/lib/subtitles";
import { SLOT, type Sheet } from "@/lib/worksheet";

// Bài nghe điền từ: học sinh xem video YouTube, điền các từ bị đục trong lời của video

export type GapWord = {
  text: string;
  // Dấu câu, khoảng trắng thì không đục được
  isWord: boolean;
  isGap: boolean;
  // Đáp án khác cũng đúng, cách nhau bằng dấu /
  also: string;
};
export type GapLine = { start: number; end: number; words: GapWord[] };

// Cứ bao nhiêu từ thì đục một từ
export const gapLevels = { few: 15, medium: 9, many: 6 };
export type GapLevel = keyof typeof gapLevels;
export const MAX_GAPS = 150;

export function splitLine(text: string): GapWord[] {
  const words: GapWord[] = [];
  const add = (part: string, isWord: boolean) => {
    if (part) words.push({ text: part, isWord, isGap: false, also: "" });
  };
  let from = 0;
  for (const match of text.matchAll(WORD)) {
    add(text.slice(from, match.index), false);
    add(match[0], true);
    from = match.index + match[0].length;
  }
  add(text.slice(from), false);
  return words;
}

export const lineText = ({ words }: GapLine) =>
  words.map(({ text }) => text).join("");

export const toGapLines = (sentences: Sentence[]): GapLine[] =>
  sentences.map(({ text, start, end }) => ({
    start,
    end,
    words: splitLine(text.replaceAll(SLOT, "")),
  }));

// Sửa chữ của một câu mà vẫn giữ các từ đã đục
export function editLine(line: GapLine, text: string): GapLine {
  const words = splitLine(text.replaceAll(SLOT, "").trim());
  for (const old of line.words.filter(({ isGap }) => isGap)) {
    const same = words.find(
      (word) =>
        word.isWord &&
        !word.isGap &&
        word.text.toLowerCase() === old.text.toLowerCase(),
    );
    if (same) Object.assign(same, { isGap: true, also: old.also });
  }
  return { ...line, words };
}

export const countGaps = (lines: GapLine[]) =>
  lines.flatMap(({ words }) => words).filter(({ isGap }) => isGap).length;

// Đục lại từ đầu: rải đều cả bài, ưu tiên từ dài, bỏ qua từ quá quen và tên riêng
export function suggestGaps(lines: GapLine[], level: GapLevel): GapLine[] {
  const result = lines.map((line) => ({
    ...line,
    words: line.words.map((word) => ({ ...word, isGap: false, also: "" })),
  }));
  const all = result.flatMap(({ words }) =>
    words
      .filter(({ isWord }) => isWord)
      .map((word, index) => ({ word, isFirst: index === 0 })),
  );
  const used = new Set<string>();
  const scoreOf = (index: number) => {
    const { word, isFirst } = all[index];
    const lower = word.text.toLowerCase();
    const root = lower.replace(/['’].*/, "");
    if (used.has(lower) || root.length < 4 || commonWords.has(root)) return 0;
    if (/^\p{Lu}/u.test(word.text) && !isFirst) return 0;
    // Hai chỗ trống sát nhau thì nghe không kịp
    const near = all.slice(Math.max(0, index - 2), index + 3);
    return near.some((item) => item.word.isGap) ? 0 : Math.min(root.length, 10);
  };
  const size = Math.max(gapLevels[level], Math.ceil(all.length / MAX_GAPS));
  for (let from = 0; from < all.length; from += size) {
    let best = -1;
    let bestScore = 0;
    for (let i = from; i < Math.min(from + size, all.length); i++) {
      const score = scoreOf(i);
      if (score > bestScore) [best, bestScore] = [i, score];
    }
    if (best < 0) continue;
    all[best].word.isGap = true;
    used.add(all[best].word.text.toLowerCase());
  }
  return result;
}

const acceptedOf = ({ text, also }: GapWord) => [
  text,
  ...also
    .split("/")
    .map((part) => part.trim())
    .filter((part) => /[\p{L}\p{N}]/u.test(part))
    .slice(0, 10),
];

// Đề không được chứa từ đã đục, từ đó chỉ nằm trong đáp án
export function buildVideoSheet(
  id: string,
  lines: GapLine[],
): { sheet: Sheet; key: KeyItem[] } {
  const gaps = lines.flatMap(({ words }) => words.filter((word) => word.isGap));
  return {
    sheet: {
      blocks: lines.map(({ words }) =>
        words.map(({ text, isGap }) => (isGap ? SLOT : text)).join(""),
      ),
      inputs: gaps.map(() => ({ kind: "text" })),
      video: { id, lines: lines.map(({ start, end }) => ({ start, end })) },
    },
    key: gaps.map((word, index) => ({
      section: "",
      label: String(index + 1),
      accepted: acceptedOf(word),
    })),
  };
}

// Mở lại bài đã giao để giáo viên sửa
export function readVideoSheet(sheet: Sheet, key: KeyItem[]): GapLine[] {
  let at = 0;
  return sheet.blocks.map((block, index) => ({
    start: sheet.video?.lines[index]?.start ?? 0,
    end: sheet.video?.lines[index]?.end ?? 0,
    words: String(block)
      .split(SLOT)
      .flatMap((part, i): GapWord[] => {
        if (i === 0) return splitLine(part);
        const [text = "", ...also] = key[at++]?.accepted ?? [];
        return [
          { text, isWord: true, isGap: true, also: also.join(" / ") },
          ...splitLine(part),
        ];
      }),
  }));
}

export const isVideoSheet = ({ blocks, video }: Sheet) =>
  video !== undefined &&
  /^[\w-]{11}$/.test(video.id) &&
  Array.isArray(video.lines) &&
  video.lines.length === blocks.length &&
  blocks.every((block) => typeof block === "string") &&
  video.lines.every(
    ({ start, end }) =>
      Number.isFinite(start) && Number.isFinite(end) && end > start,
  );
