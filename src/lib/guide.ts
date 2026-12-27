import type { Question } from "@/lib/answer-key";
import { SLOT, type Exercise, type SheetInput } from "@/lib/worksheet";

// Lời giải chi tiết của một câu. Phần nào không cần thì để trống.
export type GuideItem = {
  // Câu làm dẫn chứng, chép y nguyên từ bài đọc hoặc script
  quote: string;
  quoteVi: string;
  // Nghĩa của câu hỏi (hoặc của câu đã điền đúng)
  questionVi: string;
  // Vì sao đáp án đúng
  why: string;
  // Nghĩa từng lựa chọn, và vì sao lựa chọn đó sai
  options: { value: string; vi: string; why: string }[];
};
// Từ trong [ngoặc vuông] của script là chỗ học sinh phải điền lại
export type Guide = { script: string; items: GuideItem[]; ready: boolean };
export type SavedGuide = Guide & { updated_at: string };
export type ScriptPractice = {
  script: string;
  answers: string[];
  results: boolean[];
};

export const PASS_PERCENT = 70;

export const emptyItem = (input?: SheetInput): GuideItem => ({
  quote: "",
  quoteVi: "",
  questionVi: "",
  why: "",
  options: (input?.options ?? [])
    .filter((option) => option.text !== undefined)
    .map(({ value }) => ({ value, vi: "", why: "" })),
});

export const hasContent = (item: GuideItem | undefined) =>
  Boolean(
    item &&
    (item.quote ||
      item.quoteVi ||
      item.questionVi ||
      item.why ||
      item.options.some((option) => option.vi || option.why)),
  );

// Đề có nhiều bài nghe, bài đọc: số câu tính riêng trong từng bài
export const questionLabels = (questions: Question[], exercises: Exercise[]) =>
  exercises.flatMap(({ title, first, count }) =>
    labelsOf(
      questions.slice(first, first + count).map((question) => ({
        ...question,
        section:
          title && question.section.startsWith(title)
            ? question.section.slice(title.length).replace(/^, /, "")
            : question.section,
      })),
    ),
  );

// Số câu bắt đầu lại ở mỗi phần thì ghi kèm tên phần cho khỏi nhầm
function labelsOf(questions: Question[]) {
  const seen = new Set<string>();
  const repeated = questions.some(({ label }) => {
    const again = seen.has(label);
    seen.add(label);
    return again;
  });
  return questions.map(({ section, label }) =>
    repeated && section
      ? `${section.replace(/^exercise\s*/i, "Ex")} Q${label}`
      : `Q${label}`,
  );
}

export function percentRight(results: (boolean | null)[] | null) {
  const graded = (results ?? []).filter((result) => result !== null);
  const right = graded.filter(Boolean).length;
  return {
    right,
    total: graded.length,
    percent: graded.length ? Math.floor((right * 100) / graded.length) : 0,
  };
}

// ===== Script bài nghe =====
const GAP = /\[([^[\]\n]+)\]/g;
export const WORD = /[\p{L}\p{N}](?:[\p{L}\p{N}'’-]*[\p{L}\p{N}])?/gu;

// Script mới lấy từ file Word: bỏ định dạng, ngoặc vuông có sẵn không phải là chỗ trống
export function cleanScript(text: string) {
  return text
    .replace(/<[^<>\n]*>/g, "")
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Script của các bài nghe được lưu chung, cách nhau bằng ký tự sang trang. Database cũng tách
// theo ký tự này (private.practice_script).
const SCRIPT_BREAK = "\f";
export const joinScripts = (scripts: string[]) => scripts.join(SCRIPT_BREAK);
export const splitScripts = (script: string) => script.split(SCRIPT_BREAK);

export const plainScript = (script: string) => script.replace(GAP, "$1");
export const gapsOf = (script: string) =>
  [...script.matchAll(GAP)].map((match) => match[1]);

export type ScriptWord = {
  text: string;
  isWord: boolean;
  isGap: boolean;
  // Tên người nói ở đầu dòng, không đục lỗ được
  isSpeaker: boolean;
};

export const speakerOf = (line: string) =>
  line.match(/^\s*(?:\d{1,2}:\d{2}\s*)?[\p{L}][\p{L}\p{N} .'’-]{0,30}:/u)?.[0]
    .length ?? 0;

export function scriptWords(script: string): ScriptWord[][] {
  return script.split("\n").map((line) => {
    const words: ScriptWord[] = [];
    const start = speakerOf(line);
    const add = (text: string, isWord = false, isGap = false) => {
      if (text) words.push({ text, isWord, isGap, isSpeaker: false });
    };
    const addPlain = (text: string) => {
      let from = 0;
      for (const match of text.matchAll(WORD)) {
        add(text.slice(from, match.index));
        add(match[0], true);
        from = match.index + match[0].length;
      }
      add(text.slice(from));
    };
    if (start > 0) {
      words.push({
        text: line.slice(0, start),
        isWord: false,
        isGap: false,
        isSpeaker: true,
      });
    }
    let from = start;
    for (const match of line.matchAll(GAP)) {
      if (match.index < start) continue;
      addPlain(line.slice(from, match.index));
      add(match[1], true, true);
      from = match.index + match[0].length;
    }
    addPlain(line.slice(from));
    return words;
  });
}

export const joinScript = (lines: ScriptWord[][]) =>
  lines
    .map((line) =>
      line.map(({ text, isGap }) => (isGap ? `[${text}]` : text)).join(""),
    )
    .join("\n");

export function toggleGap(script: string, line: number, word: number) {
  const lines = scriptWords(script);
  const target = lines[line]?.[word];
  if (target?.isWord) target.isGap = !target.isGap;
  return joinScript(lines);
}

// Bài ngắn 10 đến 15 chỗ, bài dài (khoảng hơn 2 phút rưỡi) 20 đến 25 chỗ
const LONG_SCRIPT_WORDS = 350;
export function gapRange(script: string): { min: number; max: number } {
  const count = plainScript(script).match(WORD)?.length ?? 0;
  const [min, max] = count > LONG_SCRIPT_WORDS ? [20, 25] : [10, 15];
  // Đoạn quá ngắn thì không đục dày hơn một phần tư số từ
  const most = Math.floor(count / 4);
  return { min: Math.min(min, most), max: Math.min(max, most) };
}

export const commonWords = new Set(
  "about after again also always another anything around away back because been before being both came come could does doing done down each even every everyone everything first from gets getting give goes going gonna good great have having here into just keep know last later like little look made make many maybe more most much must need never next okay only other over people please really right said same says should some something still such sure take than thank that their them then there these they thing things think this those through time today told took very want wanted well went were what when where which while will with without would yeah year years your yours yourself".split(
    " ",
  ),
);

// Chọn chỗ trống khi không có AI, hoặc bù cho đủ số khi AI chọn thiếu: ưu tiên từ có trong
// đáp án, rồi từ trong câu làm dẫn chứng, rồi từ dài. Rải đều cả bài.
export function pickGaps(
  script: string,
  answers: string[] = [],
  quotes: string[] = [],
) {
  const lines = scriptWords(script);
  const { min, max } = gapRange(script);
  const wordsIn = (texts: string[]) =>
    new Set(texts.flatMap((text) => text.toLowerCase().match(WORD) ?? []));
  const inAnswers = wordsIn(answers);
  const inQuotes = wordsIn(quotes);
  const all = lines.flat().filter((word) => word.isWord);
  let left = max - all.filter((word) => word.isGap).length;
  const target = Math.round((min + max) / 2);

  const used = new Set(
    all.filter((word) => word.isGap).map((word) => word.text.toLowerCase()),
  );
  const scoreOf = (word: ScriptWord, index: number) => {
    const lower = word.text.toLowerCase();
    const isName =
      /^\p{Lu}/u.test(word.text) && index > 0 && !inAnswers.has(lower);
    if (word.isGap || used.has(lower) || isName) return 0;
    const root = lower.replace(/['’].*/, "");
    if (root.length < 4 || commonWords.has(root)) return 0;
    return (
      Math.min(lower.length, 10) +
      (inAnswers.has(lower) ? 20 : inQuotes.has(lower) ? 8 : 0)
    );
  };
  // Hai chỗ trống cách nhau ít nhất vài từ thì mới nghe kịp
  const nearGap = (index: number, gap: number) =>
    all
      .slice(Math.max(0, index - gap), index + gap + 1)
      .some((word) => word.isGap);

  const choose = (index: number) => {
    all[index].isGap = true;
    used.add(all[index].text.toLowerCase());
    left--;
  };

  // Từ là đáp án thì đục trước
  all.forEach((word, index) => {
    if (left <= 0 || !inAnswers.has(word.text.toLowerCase())) return;
    if (scoreOf(word, index) > 0 && !nearGap(index, 1)) choose(index);
  });

  const size = Math.max(1, Math.ceil(all.length / Math.max(1, target)));
  for (let from = 0; from < all.length && left > 0; from += size) {
    if (all.slice(from, from + size).some((word) => word.isGap)) continue;
    let best = -1;
    let bestScore = 0;
    for (let i = from; i < Math.min(from + size, all.length); i++) {
      const score = nearGap(i, 3) ? 0 : scoreOf(all[i], i);
      if (score > bestScore) [best, bestScore] = [i, score];
    }
    if (best >= 0) choose(best);
  }
  return joinScript(lines);
}

// AI trả về từng cụm ngắn chép từ script, từ cần đục nằm trong ngoặc vuông.
// Cụm nào không khớp với script thì bỏ qua.
export function placeGaps(script: string, phrases: string[]) {
  const lines = scriptWords(plainScript(script));
  const all = lines.flat().filter((word) => word.isWord);
  const same = (text: string) => text.toLowerCase().replaceAll("’", "'");
  const { max } = gapRange(script);
  let count = 0;
  for (const phrase of phrases) {
    if (count >= max) break;
    const wanted = scriptWords(phrase)
      .flat()
      .flatMap(({ text, isGap }) =>
        [...text.matchAll(WORD)].map((match) => ({ text: match[0], isGap })),
      );
    if (!wanted.some((word) => word.isGap)) continue;
    const start = all.findIndex((_, index) =>
      wanted.every(
        (word, i) =>
          all[index + i] && same(all[index + i].text) === same(word.text),
      ),
    );
    if (start < 0) continue;
    wanted.forEach((word, i) => {
      if (word.isGap && !all[start + i].isGap && count < max) {
        all[start + i].isGap = true;
        count++;
      }
    });
  }
  return joinScript(lines);
}

export const blankScript = (script: string) => script.replace(GAP, SLOT);

// Dữ liệu từ trình duyệt của giáo viên, chỉ giữ đúng các phần của lời giải
export function parseGuideItems(value: unknown): GuideItem[] {
  if (!Array.isArray(value)) return [];
  const text = (part: unknown) =>
    typeof part === "string" ? part.trim().slice(0, 5000) : "";
  return value.map((item) => ({
    quote: text(item?.quote),
    quoteVi: text(item?.quoteVi),
    questionVi: text(item?.questionVi),
    why: text(item?.why),
    options: (Array.isArray(item?.options) ? item.options : [])
      .slice(0, 12)
      .map((option: Record<string, unknown> | null) => ({
        value: text(option?.value),
        vi: text(option?.vi),
        why: text(option?.why),
      })),
  }));
}
