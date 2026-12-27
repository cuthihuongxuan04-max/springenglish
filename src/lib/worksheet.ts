import type { KeyItem } from "@/lib/answer-key";
import type { DocBlock } from "@/lib/read-docx";

// Đổi đề Word thành bài làm ngay trên web: tìm chỗ học sinh cần điền, rồi lấy đáp án từ
// file đáp án, từ mục ANSWER KEY cuối file hoặc từ chỗ giáo viên tô màu.
// Không dùng AI; giáo viên xem lại và sửa trước khi giao.

export type SheetInput = {
  // text: ô ngắn trong câu, long: viết cả câu, essay: viết đoạn văn
  kind: "text" | "long" | "essay" | "choice";
  options?: { value: string; text?: string }[];
  // Số từ cần điền, khi đề cho nhiều gạch trong một chỗ trống
  words?: number;
};
// Mỗi SLOT trong blocks là chỗ trả lời của câu kế tiếp trong inputs.
// Chữ trong blocks chỉ có các dấu <b>, <u>, <s>.
export type Sheet = {
  blocks: DocBlock[];
  inputs: SheetInput[];
  // Đề có nhiều bài nghe, bài đọc thì các bài nằm nối tiếp nhau trong blocks và inputs
  exercises?: ExerciseInfo[];
  // Bài xem video YouTube điền từ (src/lib/video-gaps.ts): mỗi đoạn trong blocks là một câu
  // trong video, lines là giờ của câu đó
  video?: { id: string; lines: { start: number; end: number }[] };
};
export type ExerciseKind = "listening" | "reading";
export type ExerciseInfo = {
  kind: ExerciseKind;
  title: string;
  // Bài này gồm bao nhiêu đoạn, bao nhiêu câu
  blocks: number;
  questions: number;
  // Đường dẫn file audio của riêng bài này
  audio?: string;
};
export type Worksheet = { sheet: Sheet; key: KeyItem[]; hasPictures: boolean };

export const SLOT = "\uE000";
export const MAX_SHEET_QUESTIONS = 300;

// ===== Chữ có định dạng: marks[i] là các thẻ mở của ký tự thứ i =====
type Rich = { text: string; marks: string[] };

function parseRich(marked: string): Rich {
  const open: string[] = [];
  let text = "";
  const marks: string[] = [];
  for (const [token, close] of marked.matchAll(
    /<(\/?)(?:b|u|s|c|hl)(?: [^<>]*)?>|[\s\S]/g,
  )) {
    if (close === undefined) {
      text += token;
      const current = open.join("");
      for (let i = 0; i < token.length; i++) marks.push(current);
    } else if (close) open.pop();
    else open.push(token);
  }
  return { text, marks };
}

const slice = ({ text, marks }: Rich, from: number, to?: number): Rich => ({
  text: text.slice(from, to),
  marks: marks.slice(from, to),
});
const join = (...parts: Rich[]): Rich => ({
  text: parts.map((part) => part.text).join(""),
  marks: parts.flatMap((part) => part.marks),
});
const plain = (text: string): Rich => ({
  text,
  marks: Array.from({ length: text.length }, () => ""),
});
function trim(rich: Rich): Rich {
  const start = rich.text.length - rich.text.trimStart().length;
  return slice(rich, start, Math.max(start, rich.text.trimEnd().length));
}
function splitLines(rich: Rich) {
  const lines: Rich[] = [];
  let from = 0;
  for (let i = 0; i <= rich.text.length; i++) {
    if (i === rich.text.length || rich.text[i] === "\n") {
      lines.push(slice(rich, from, i));
      from = i + 1;
    }
  }
  return lines;
}

// Học sinh chỉ thấy đậm, gạch chân, gạch ngang. Màu chữ và tô nền có thể làm lộ đáp án.
function toMarked({ text, marks }: Rich, hidden = "") {
  const keep = ["b", "u", "s"].filter((mark) => mark !== hidden);
  let result = "";
  for (let i = 0; i < text.length;) {
    let end = i + 1;
    while (end < text.length && marks[end] === marks[i]) end++;
    const part = text.slice(i, end);
    const tags = part.trim()
      ? keep.filter((mark) => marks[i].includes(`<${mark}>`))
      : [];
    result +=
      tags.map((tag) => `<${tag}>`).join("") +
      part +
      tags
        .reverse()
        .map((tag) => `</${tag}>`)
        .join("");
    i = end;
  }
  return result;
}

// ===== Nhận dạng =====
export const BLANK = String.raw`(?:_{2,}|[.…]{4,}|…{2,})(?:[^\S\n]*(?:_{2,}|[.…]{4,}|…{2,}))*`;
// "1   I (lay / laid) down" không có dấu chấm sau số vẫn là câu 1
const numbered =
  /^\s*(?:(?:question|câu)\s*(\d{1,3})\s*[.):]?|(\d{1,3})(?:\s*[.):]|(?=\s{2,}[^\n]*\([^()/\n]{1,60}\/)))\s*/iu;
const headingWord =
  /^((?:exercise|ex|bài tập|bài|task|activity|section|phần|part|passage)\.?\s*(?:\d{1,2}(?:\.\d{1,2})?|[IVX]{1,4}|[A-H]))(?![\p{L}\d])/iu;
const headingCode = /^([A-Z]{1,2}\d{1,2})\s*(?:[.:·–-]|$)/u;
const headingRoman = /^(I{1,3}|IV|VI{0,3}|IX|X)\.\s/u;
const keyHeading =
  /^(?:(?:the |suggested )?answers?(?: keys?)?|keys?|đáp án(?: tham khảo)?)\s*:?$/iu;
const nameLine =
  /^\W*(?:full name|name|student(?:'s name)?|họ (?:và |, )?tên[^:]{0,20}|lớp|class|date|score|điểm|marker|số báo danh|sbd|mã đề|trường|school|link[\p{L} ]*)\s*:/iu;
const taskVerb =
  /\b(?:complete|rewrite|re-write|write|correct|fill|choose|give|answer|find|translate|put|make|use|match|decide|combine|change|turn|circle|underline)\b|điền|viết|chọn|sửa|dịch|tìm|chia|hoàn thành|đặt câu|trả lời|nối|khoanh/iu;
const chooseVerb =
  /\b(?:choose|circle|underline|select|correct (?:form|word|option|answer))\b|chọn|khoanh|gạch chân/iu;
const slashChoice = /\(([^()/]{1,60}(?:\s*\/\s*[^()/]{1,60})+)\)/gu;

function headingOf(text: string) {
  const line = text.trim();
  return (
    line.match(headingWord)?.[1] ??
    line.match(headingCode)?.[1] ??
    line.match(headingRoman)?.[1]
  );
}

// Đặt tên phần không trùng nhau. Đề và đáp án dùng chung cách đặt nên khớp được với nhau.
function createSections() {
  const used = new Set<string>();
  let parent = "";
  let base = "";
  const unique = (name: string) => {
    let result = name;
    for (let n = 2; used.has(sectionKey(result)); n++)
      result = `${name} (${n})`;
    used.add(sectionKey(result));
    return result;
  };
  return {
    enter(heading: string) {
      if (/^(?:part|phần|section|[IVX]+$)/iu.test(heading)) parent = heading;
      base =
        used.has(sectionKey(heading)) && parent && parent !== heading
          ? `${parent}, ${heading}`
          : heading;
      return unique(base);
    },
    // Đánh số lại từ 1 mà không có tên phần thì vẫn là một phần mới
    restart: () => unique(base || "Phần 1"),
  };
}
const sectionKey = (name: string) =>
  same(name)
    .replace(/^(.*, )?ex\.? ?(?=\d)/, "$1exercise ")
    .replace(/bài tập/, "bài");

// "Write T, F or NG", "True / False / Not Given", "Yes / No / Not Given"
function truthOptions(text: string): string[] | undefined {
  const notGiven = /\bNG\b|not given/i.test(text) ? ["NG"] : [];
  if (/\bT\b[^\n]{0,80}\bF\b/.test(text)) return ["T", "F", ...notGiven];
  if (/\btrue\b[^\n]{0,80}\bfalse\b/i.test(text)) {
    return ["True", "False", ...notGiven];
  }
  if (/\bY\b[^\n]{0,80}\bN\b/.test(text)) return ["Y", "N", ...notGiven];
  if (/\byes\b[^\n]{0,80}\bno\b[^\n]{0,80}not given/i.test(text)) {
    return ["Yes", "No", "NG"];
  }
}

type Option = { letter: string; start: number; textStart: number; end: number };
// Tìm "A. ... B. ... C. ..." theo đúng thứ tự chữ cái, bắt đầu từ chữ first
function findOptions(text: string, first: string): Option[] {
  const found: Option[] = [];
  let from = 0;
  let code = first.charCodeAt(0);
  while (code <= 72) {
    const letter = String.fromCharCode(code);
    const pattern = new RegExp(
      `(^|[\\s])(\\(?${letter}(?:[.):]|(?=\\s{2,}|\\t)))\\s*`,
      "g",
    );
    pattern.lastIndex = from;
    const match = pattern.exec(text);
    if (!match) break;
    const start = match.index + match[1].length;
    if (found.length > 0) found[found.length - 1].end = match.index;
    found.push({
      letter,
      start,
      textStart: match.index + match[0].length,
      end: text.length,
    });
    from = match.index + match[0].length;
    // Đáp án trống như "A. B. C." vẫn cần đọc được chữ cái kế tiếp
    if (from > 0 && /\s/.test(text[from - 1])) from--;
    code++;
  }
  return found;
}

type Choice = { letter: string; rich: Rich; whole: Rich };
// Đáp án được tô khác các lựa chọn còn lại: đúng một lựa chọn có dấu đó
function markedChoice(choices: Choice[]) {
  for (const mark of ["hl", "c", "b", "u"]) {
    const having = choices.filter(({ whole }) =>
      whole.marks.some(
        (marks, i) =>
          /\S/.test(whole.text[i]) && new RegExp(`<${mark}[ >]`).test(marks),
      ),
    );
    if (having.length === 1) return { letter: having[0].letter, mark };
  }
}

// ===== Đọc file thành từng dòng =====
type Line = { rich: Rich; boxed: boolean };
type Item = Line | Rich[][];

const isRed = (marks: string) => {
  const color = marks.match(/<c ([0-9a-f]{6})>/i)?.[1];
  if (!color) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r >= 150 && g < 90 && b < 90;
};

// Gạch chân trên khoảng trắng và ngoặc trống "(    )" cũng là chỗ trống
function drawBlanks({ text, marks }: Rich): Rich {
  const lined = (i: number) =>
    i < text.length && /[ \t\u00A0]/.test(text[i]) && marks[i].includes("<u>");
  let result = "";
  const kept: string[] = [];
  for (let i = 0; i < text.length;) {
    let end = i;
    while (lined(end)) end++;
    // Một dấu tab cũng là cả một đoạn gạch dài
    const isGap = end - i >= 3 || text.slice(i, end).includes("\t");
    end = Math.max(end, i + 1);
    const part = isGap ? "_".repeat(Math.max(4, end - i)) : text.slice(i, end);
    result += part;
    for (let n = 0; n < part.length; n++) kept.push(marks[i]);
    i = end;
  }
  result = result.replace(
    /\((\s{2,})\)/g,
    (_, space: string) => `(${"_".repeat(space.length)})`,
  );
  return { text: result, marks: kept };
}

// Bảng chỉ để dàn trang thì trải thành dòng, bảng thật thì giữ lại
function toItems(blocks: DocBlock[]): Item[] {
  const items: Item[] = [];
  const addLines = (rich: Rich, boxed: boolean) => {
    for (const line of splitLines(rich)) items.push({ rich: line, boxed });
  };
  for (const block of blocks) {
    if (typeof block === "string") {
      addLines(drawBlanks(parseRich(block)), false);
      continue;
    }
    const table = block.map((row) =>
      row.map((cell) => trim(drawBlanks(parseRich(cell)))),
    );
    const holdsQuestions = table.some((row) =>
      row.some(
        ({ text }) =>
          text.includes("\n") &&
          text.split("\n").some((line) => numbered.test(line)) &&
          /(^|\n)\s*A[.)]/.test(text),
      ),
    );
    if (holdsQuestions || table.every((row) => row.length === 1)) {
      for (const cell of table.flat()) addLines(cell, !holdsQuestions);
      continue;
    }
    let rows: Rich[][] = [];
    for (const row of table) {
      const line = row
        .filter((cell) => cell.text)
        .reduce(
          (all, cell) => (all.text ? join(all, plain("\t"), cell) : cell),
          plain(""),
        );
      if (findOptions(line.text, "A").length >= 2) {
        if (rows.length > 0) items.push(rows);
        rows = [];
        items.push({ rich: line, boxed: false });
      } else rows.push(row);
    }
    if (rows.length > 0) items.push(rows);
  }
  return items;
}

// File của giáo viên đã điền sẵn: chữ đỏ, hoặc chữ được tô ngay sau (1), (2)..., là đáp án.
// Đổi chúng lại thành chỗ trống và nhớ đáp án bằng dấu @số.
function emptyFilledAnswers(items: Item[], answers: string[]): Item[] {
  const all = items.flatMap((item) =>
    Array.isArray(item) ? item.flat() : [item.rich],
  );
  if (all.some(({ text }) => new RegExp(BLANK).test(text))) return items;

  const findRuns = ({ text, marks }: Rich, wholeCell: boolean) => {
    const runs: { from: number; to: number }[] = [];
    if (findOptions(text, "A").length > 0 || /answer|key|đáp án/i.test(text)) {
      return runs;
    }
    for (let i = 0; i < text.length;) {
      const answer = isRed(marks[i])
        ? isRed
        : /\(\d{1,3}\)\s*$/.test(text.slice(0, i)) &&
            /<(c|hl|u)[ >]/.test(marks[i])
          ? (mark: string) => /<(c|hl|u)[ >]/.test(mark)
          : undefined;
      let end = i + 1;
      if (answer && /\S/.test(text[i])) {
        while (end < text.length && answer(marks[end]) && text[end] !== "\n") {
          end++;
        }
        const length = text.slice(i, end).trimEnd().length;
        runs.push({ from: i, to: i + length });
      }
      i = end;
    }
    // Dòng chữ đỏ không có số câu thường chỉ là tiêu đề
    return wholeCell || numbered.test(text) || /\(\d{1,3}\)/.test(text)
      ? runs.filter(({ from }) => from > 0 || wholeCell)
      : /^\s*(?:→|=>)/.test(text)
        ? runs
        : [];
  };
  const count = items.reduce(
    (total, item) =>
      total +
      (Array.isArray(item)
        ? item
            .slice(1)
            .flat()
            .map((cell) => findRuns(cell, true))
        : [findRuns(item.rich, false)]
      ).flat().length,
    0,
  );
  if (count < 3) return items;

  const empty = (rich: Rich, wholeCell: boolean) => {
    let result = plain("");
    let from = 0;
    for (const run of findRuns(rich, wholeCell)) {
      const mark = `@${answers.length}@`;
      answers.push(toKeyText(slice(rich, run.from, run.to)));
      result = join(result, slice(rich, from, run.from), {
        text: "____",
        marks: [mark, mark, mark, mark],
      });
      from = run.to;
    }
    return join(result, slice(rich, from));
  };
  return items.map((item) =>
    Array.isArray(item)
      ? item.map((row, i) =>
          i === 0 ? row : row.map((cell) => empty(cell, true)),
        )
      : { ...item, rich: empty(item.rich, false) },
  );
}

const toKeyText = ({ text }: Rich) => text.replace(/\s+/g, " ").trim();

// ===== Tìm câu hỏi =====
type Found = {
  section: string;
  label: string;
  input: SheetInput;
  // Đáp án thấy ngay trong đề
  own?: string;
  // Chữ đứng trước chỗ viết câu, ví dụ "I wish"
  prefix?: string;
  // Các ô cùng hàng khi câu nằm trong bảng, null là ô cần điền
  row?: { cells: (string | null)[]; column: number };
};
// Đoạn đề có chỗ trống, để dò xem file đáp án điền gì vào đúng đoạn đó
type Gap = { parts: string[]; questions: number[] };
type Parsed = { blocks: DocBlock[]; found: Found[]; gaps: Gap[]; rest: Item[] };

function parseSheet(blocks: DocBlock[]): Parsed {
  const answers: string[] = [];
  const raw = toItems(blocks);
  const textOf = (item: Item | undefined) =>
    item && !Array.isArray(item) ? item.rich.text.trim() : "";

  // Mục ANSWER KEY ở cuối file là của giáo viên, không đưa vào đề
  let end = raw.findIndex(
    (item, i) =>
      keyHeading.test(textOf(item)) &&
      raw
        .slice(0, i)
        .some(
          (before) =>
            Array.isArray(before) ||
            numbered.test(textOf(before)) ||
            /\(\d+\)/.test(textOf(before)),
        ),
  );
  if (end < 0) end = raw.length;
  const items = emptyFilledAnswers(
    raw.slice(0, end).filter((item) => {
      const text = textOf(item);
      return !(nameLine.test(text) && /[_.…]{4,}/.test(text));
    }),
    answers,
  );

  // Chia phần trước để biết cả phần có chỗ điền hay không
  const sectionOf: number[] = [];
  const names = [""];
  const sections = createSections();
  let last = 0;
  items.forEach((item, i) => {
    const text = textOf(item);
    const heading = headingOf(text);
    const number = text.match(numbered);
    if (heading) {
      names.push(sections.enter(heading));
      last = 0;
    } else if (number && !Array.isArray(item) && !item.boxed) {
      const value = Number(number[1] ?? number[2]);
      if (value === 1 && last > 1) {
        names.push(sections.restart());
        for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
          const before = textOf(items[j]);
          if (
            Array.isArray(items[j]) ||
            numbered.test(before) ||
            /^\(?[A-H][.)]/.test(before) ||
            new RegExp(BLANK).test(before)
          ) {
            break;
          }
          sectionOf[j] = names.length - 1;
        }
      }
      last = value;
    }
    sectionOf.push(names.length - 1);
  });

  const result: DocBlock[] = [];
  const found: Found[] = [];
  const gaps: Gap[] = [];
  const blank = new RegExp(BLANK, "g");
  const hasBlank = (text: string) => new RegExp(BLANK).test(text);
  const onlyBlank = (text: string) =>
    new RegExp(`^\\s*(?:→|=>|⇒|➔|->|-|:)?\\s*(?:${BLANK})\\s*[.]?\\s*$`).test(
      text,
    );
  const arrow = /^\s*(?:→|=>|⇒|➔|->)\s*/;

  function readOptions(index: number, rest: Rich) {
    // "A: ... B: ..." là lời thoại nếu ngay sau đó mới tới các lựa chọn A. B. C.
    const isTalk =
      /^\s*A:/.test(rest.text) &&
      [1, 2, 3, 4].some((step) => {
        const item = items[index + step];
        if (!item || Array.isArray(item)) return false;
        const options = findOptions(trim(item.rich).text, "A");
        return options[0]?.start === 0 && options.length >= 2;
      });
    const inline = isTalk ? [] : findOptions(rest.text, "A");
    const choices: Choice[] = [];
    const add = (rich: Rich, options: Option[]) => {
      for (const { letter, start, textStart, end } of options) {
        choices.push({
          letter,
          rich: trim(slice(rich, textStart, end)),
          whole: slice(rich, start, end),
        });
      }
    };
    const stem = [inline.length > 0 ? slice(rest, 0, inline[0].start) : rest];
    add(rest, inline);
    const waiting: Rich[] = [];
    // Dạng sắp xếp câu: a. b. c. d. e. nằm giữa số câu và các lựa chọn
    const isOrdering = (text: string) => /^\s*[a-h]\.\s/.test(text);
    const optionsFollow = (from: number, letter: string) => {
      const item = items
        .slice(from)
        .find((other) => Array.isArray(other) || other.rich.text.trim());
      if (!item || Array.isArray(item)) return false;
      const options = findOptions(trim(item.rich).text, letter);
      return options[0]?.start === 0 && options.length >= 2;
    };
    let next = index + 1;
    for (let j = index + 1; j < items.length; j++) {
      const item = items[j];
      if (Array.isArray(item)) break;
      const { text } = item.rich;
      if (!text.trim()) continue;
      const expected = String.fromCharCode(65 + choices.length);
      const line = trim(item.rich);
      const options = findOptions(line.text, expected);
      if (options[0]?.start === 0) {
        stem.push(...waiting.splice(0));
        add(line, options);
        next = j + 1;
      } else if (
        choices.length > 0 ||
        waiting.length >=
          ([rest, ...waiting, line].some((item) => isOrdering(item.text))
            ? 12
            : 2) ||
        numbered.test(text) ||
        headingOf(text) ||
        (hasBlank(text) && !optionsFollow(j + 1, expected)) ||
        arrow.test(text)
      ) {
        break;
      } else waiting.push(line);
    }
    if (choices.length < 2 || choices.length > 5) return null;
    return { stem, choices, next };
  }

  // Trắc nghiệm có cùng số với chỗ trống trong bài đọc thì chỉ trả lời ở phần trắc nghiệm
  const choiceLabels = new Set<string>();
  items.forEach((item, i) => {
    if (Array.isArray(item)) return;
    const number = item.rich.text.match(numbered);
    if (number && readOptions(i, slice(item.rich, number[0].length))) {
      choiceLabels.add(`${sectionOf[i]}/${Number(number[1] ?? number[2])}`);
    }
  });

  const sectionHas = names.map((_, section) => {
    let lines = 0;
    const slots = items.some((item, i) => {
      if (sectionOf[i] !== section) return false;
      if (Array.isArray(item)) {
        return item.some((row) =>
          row.some(({ text }) => !text || hasBlank(text)),
        );
      }
      const { text } = item.rich;
      if (numbered.test(text) && !item.boxed) lines++;
      return hasBlank(text) && !item.boxed;
    });
    return { slots, lines };
  });

  let instruction = "";
  let current = -1;
  const labels = new Set<string>();

  function ask(label: string, input: SheetInput, extra: Partial<Found> = {}) {
    const section = names[current];
    let unique = label.slice(0, 20);
    for (let n = 2; labels.has(`${current}/${unique}`); n++) {
      unique = `${label.slice(0, 16)}.${n}`;
    }
    labels.add(`${current}/${unique}`);
    const truth =
      input.kind === "text" || input.kind === "long"
        ? truthOptions(instruction)
        : undefined;
    found.push({
      section,
      label: unique,
      input: truth
        ? { kind: "choice", options: truth.map((value) => ({ value })) }
        : input,
      ...extra,
    });
    return SLOT;
  }
  const ownAnswer = (marks = "") => {
    const index = marks.match(/@(\d+)@/)?.[1];
    return index === undefined ? undefined : answers[Number(index)];
  };
  const countWords = (text: string) => {
    const groups = text.trim().split(/\s+/).length;
    return groups > 1 && text.includes("_") ? groups : undefined;
  };
  const nextLabel = () =>
    String(found.filter((item) => item.section === names[current]).length + 1);

  // Thay từng chỗ trống trong dòng bằng một câu hỏi
  function fill(
    rich: Rich,
    labelOf: (order: number, total: number, before: string) => string | null,
    kind: SheetInput["kind"] = "text",
  ) {
    const matches = [...rich.text.matchAll(blank)];
    let output = "";
    let from = 0;
    const parts: string[] = [];
    const questions: number[] = [];
    let part = "";
    matches.forEach((match, order) => {
      const label = labelOf(
        order,
        matches.length,
        rich.text.slice(0, match.index),
      );
      if (label === null) return;
      let start = match.index;
      let stop = start + match[0].length;
      // "( ______ )" thì bỏ ngoặc quanh chỗ trống
      const open = rich.text.slice(0, start).match(/\(\s*$/);
      const close = rich.text.slice(stop).match(/^\s*\)/);
      if (open && close) {
        start -= open[0].length;
        stop += close[0].length;
      }
      const before = slice(rich, from, start);
      output += toMarked(before);
      part = before.text;
      const prefix = part
        .split(/→|=>|⇒|➔|[.?!]\s/)
        .at(-1)
        ?.trim();
      const isLast =
        order === matches.length - 1 && /^[\s.]*$/.test(rich.text.slice(stop));
      questions.push(found.length);
      parts.push(part);
      output += ask(
        label,
        { kind, words: kind === "text" ? countWords(match[0]) : undefined },
        {
          own: ownAnswer(rich.marks[match.index]),
          prefix: isLast && prefix ? prefix : undefined,
        },
      );
      from = stop;
    });
    const tail = slice(rich, from);
    parts.push(tail.text);
    if (questions.length > 0) gaps.push({ parts, questions });
    return output + toMarked(tail);
  }

  // "(happened / was happened)" hoặc cả câu là "court / caught": bấm chọn một
  function fillChoices(rest: Rich, label: string) {
    if (!chooseVerb.test(instruction)) return null;
    const { text } = rest;
    const whole = /^\s*[^/()]{1,40}(?:\s*\/\s*[^/()]{1,40}){1,3}$/.test(text);
    const matches = whole
      ? [{ at: 0, size: text.length, inside: text }]
      : [...text.matchAll(slashChoice)].map((match) => ({
          at: match.index,
          size: match[0].length,
          inside: match[1],
        }));
    if (matches.length === 0) return null;
    let output = "";
    let from = 0;
    matches.forEach(({ at, size, inside }, order) => {
      const values = inside
        .split("/")
        .map((value) => value.trim())
        .filter(Boolean);
      let search = at;
      const marked = markedChoice(
        values.map((value) => {
          const start = text.indexOf(value, search);
          search = start + value.length;
          const part = slice(rest, start, search);
          return { letter: value, rich: part, whole: part };
        }),
      );
      output += toMarked(slice(rest, from, at));
      gaps.push({ parts: [text, ""], questions: [found.length] });
      output += ask(
        matches.length === 1
          ? label
          : `${label}${String.fromCharCode(97 + order)}`,
        { kind: "choice", options: values.map((value) => ({ value })) },
        { own: marked?.letter },
      );
      from = at + size;
    });
    return output + toMarked(slice(rest, from));
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (sectionOf[i] !== current) {
      current = sectionOf[i];
      instruction = "";
    }

    if (Array.isArray(item)) {
      result.push(readTable(item));
      continue;
    }
    const { rich, boxed } = item;
    const { text } = rich;
    const number = text.match(numbered);
    const isHeading = Boolean(headingOf(text));
    const asked = () => found.some((q) => q.section === names[current]);

    if (!text.trim()) {
      if (result.at(-1) !== "") result.push("");
      continue;
    }
    // Chỗ trống có số riêng: (1) ______
    const labelled =
      /\(\s*(\d{1,3})\s*\)\s*[.:]?\s*$|(?:^|[\s–-])(\d{1,3})\s*[.):–-]?\s*$/;
    const inlineLabels = [...text.matchAll(blank)].map((match) => {
      const own = text.slice(0, match.index).match(labelled);
      return own ? String(Number(own[1] ?? own[2])) : null;
    });
    if (
      !boxed &&
      number &&
      Number(number[1] ?? number[2]) > 0 &&
      !(isHeading && !hasBlank(text))
    ) {
      const label = String(Number(number[1] ?? number[2]));
      const rest = slice(rich, number[0].length);
      const lead = toMarked(slice(rich, 0, number[0].length));

      const options = readOptions(i, rest);
      if (options) {
        const right = markedChoice(options.choices);
        const [first, ...more] = options.stem;
        result.push(lead + toMarked(first).trimEnd());
        result.push(...more.map((line) => toMarked(line)));
        result.push(
          ask(
            label,
            {
              kind: "choice",
              options: options.choices.map(({ letter, rich: option }) => ({
                value: letter,
                text: toMarked(option, right?.mark),
              })),
            },
            { own: right?.letter },
          ),
        );
        i = options.next - 1;
        continue;
      }
      // Nhiều câu trên một dòng: 1. ____ 2. ____
      if (inlineLabels.filter(Boolean).length >= 2) {
        result.push(fill(rich, (order) => inlineLabels[order]));
        continue;
      }
      if (
        inlineLabels.some(
          (own, order) =>
            own &&
            /\(\s*\d+\s*\)\s*$/.test(
              text.slice(0, [...text.matchAll(blank)][order].index),
            ),
        )
      ) {
        result.push(fill(rich, (order) => inlineLabels[order]));
        continue;
      }
      // Dòng kế tiếp là chỗ viết câu trả lời
      let next = i + 1;
      while (
        next < items.length &&
        !Array.isArray(items[next]) &&
        !textOf(items[next])
      )
        next++;
      const nextItem = items[next];
      const nextText = textOf(nextItem);
      const writesBelow =
        nextItem &&
        !Array.isArray(nextItem) &&
        !headingOf(nextText) &&
        !numbered.test(nextText) &&
        hasBlank(nextText) &&
        (onlyBlank(nextText) || arrow.test(nextText));
      if (hasBlank(text)) {
        const total = [...text.matchAll(blank)].length;
        const longLine = arrow.test(
          text
            .slice(0, text.search(new RegExp(BLANK)))
            .match(/(?:→|=>|⇒|➔|->)[^→]*$/)?.[0] ?? "",
        );
        result.push(
          lead +
            fill(
              rest,
              (order) =>
                total === 1
                  ? label
                  : `${label}${String.fromCharCode(97 + order)}`,
              longLine ? "long" : "text",
            ),
        );
      } else if (!writesBelow) {
        const chosen = fillChoices(rest, label);
        if (chosen !== null) {
          result.push(lead + chosen);
        } else if (
          !sectionHas[current].slots &&
          sectionHas[current].lines >= 2 &&
          rest.text.trim() &&
          taskVerb.test(instruction)
        ) {
          // Cả phần không có chỗ trống nào: thêm ô trả lời dưới từng câu
          result.push(lead + toMarked(rest));
          gaps.push({ parts: [rest.text, ""], questions: [found.length] });
          result.push(ask(label, { kind: "long" }));
        } else {
          result.push(toMarked(rich));
        }
        continue;
      } else result.push(toMarked(rich));

      if (writesBelow) {
        const count = [...nextText.matchAll(blank)].length;
        const answered = hasBlank(text);
        gaps.push({ parts: [rest.text, ""], questions: [found.length] });
        result.push(
          fill(
            trim(nextItem.rich),
            (order) =>
              count === 1 && !answered
                ? label
                : `${label}${String.fromCharCode(97 + order + (answered ? 1 : 0))}`,
            "long",
          ),
        );
        i = next;
        // Nhiều dòng kẻ liền nhau vẫn là một chỗ viết
        while (textOf(items[i + 1]) && onlyBlank(textOf(items[i + 1]))) i++;
      }
      continue;
    }

    if (hasBlank(text) && !boxed && onlyBlank(text)) {
      const own = ownAnswer(rich.marks[text.search(new RegExp(BLANK))]);
      result.push(ask(asked() ? nextLabel() : "1", { kind: "essay" }, { own }));
      while (textOf(items[i + 1]) && onlyBlank(textOf(items[i + 1]))) i++;
      continue;
    }
    if (hasBlank(text) && inlineLabels.some(Boolean)) {
      result.push(
        fill(rich, (order) => {
          const own = inlineLabels[order];
          return own && own !== "0" && !choiceLabels.has(`${current}/${own}`)
            ? own
            : null;
        }),
      );
      continue;
    }
    if (hasBlank(text) && !boxed && !isHeading) {
      result.push(fill(rich, () => nextLabel()));
      continue;
    }
    if (!asked() && text.length <= 400) instruction += `${text}\n`;
    result.push(toMarked(rich));
  }

  function readTable(table: Rich[][]): string[][] {
    const headed = !table[0].some(
      ({ text }) => hasBlank(text) || /^\W*\d{1,3}\s*(?:[.)]|$)/.test(text),
    );
    const header = headed ? table[0].map(({ text }) => text) : [];
    const body = headed ? table.slice(1) : table;
    // Hàng không có số thì ô trống chỉ là chỗ điền khi cả cột đều trống
    const emptyColumn = (c: number) =>
      body.every((row) => !row[c]?.text || hasBlank(row[c].text));
    // "4. ______" trong từng ô thì mỗi ô là một câu riêng
    const cellLabel = ({ text }: Rich) => {
      const before = text.slice(0, text.search(new RegExp(BLANK)));
      const own = before.match(/(?:^|[\n(])\s*(\d{1,3})\s*[.)][^\n]*$/);
      return own ? String(Number(own[1])) : undefined;
    };
    let order = 0;
    return table.map((row, r) => {
      const example = /^(?:e\.?g|ex|example|ví dụ|vd|0)\b/iu.test(row[0].text);
      if ((headed && r === 0) || example || row.every(({ text }) => !text)) {
        return row.map((cell) => toMarked(cell));
      }
      const own = row[0].text.match(/^\W*(\d{1,3})(?:\s*[.)]|\s*$)/);
      order++;
      const label = own ? String(Number(own[1])) : String(order);
      const isSlot = (cell: Rich, c: number) =>
        hasBlank(cell.text) ||
        (!cell.text &&
          c > 0 &&
          (own ? Boolean(header[c]) || !headed : emptyColumn(c)));
      const slots = row.filter(isSlot);
      const separate =
        slots.length > 0 &&
        slots.every((cell) => cellLabel(cell) !== undefined);
      let seen = 0;
      const nameSlot = () =>
        slots.length === 1
          ? label
          : `${label}${String.fromCharCode(97 + seen++)}`;
      const saved = instruction;
      const cells = row.map((cell, c) => {
        if (!isSlot(cell, c)) {
          const number = cell.text.match(numbered);
          const chosen =
            number &&
            fillChoices(
              slice(cell, number[0].length),
              String(Number(number[1] ?? number[2])),
            );
          return chosen
            ? toMarked(slice(cell, 0, number[0].length)) + chosen
            : toMarked(cell);
        }
        // Tiêu đề cột cho biết cột nào chọn T/F, cột khác thì vẫn điền chữ
        instruction = truthOptions(header[c] ?? "")
          ? header[c]
          : slots.length === 1
            ? saved
            : "";
        const output = cell.text
          ? fill(cell, (_, total) =>
              separate && total === 1 ? cellLabel(cell)! : nameSlot(),
            )
          : ask(nameSlot(), { kind: "text" });
        found[found.length - 1].row = {
          cells: row.map((item, i) => (isSlot(item, i) ? null : item.text)),
          column: c,
        };
        instruction = saved;
        return output;
      });
      return cells;
    });
  }

  while (result[0] === "") result.shift();
  while (result.at(-1) === "") result.pop();
  return { blocks: result, found, gaps, rest: raw.slice(end) };
}

// ===== Đọc đáp án =====
type Entry = { section: string; label: string; rich: Rich; more: string[] };

const flat = (text: string) =>
  text
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
const same = (text: string) => flat(text).toLowerCase();
const isVietnamese = (text: string) =>
  /[áéíóúýãõĩũăâđêôơưàảãạằẳẵặấầẩẫậèẻẽẹếềểễệìỉĩịòỏõọốồổỗộớờởỡợùủũụứừửữựỳỷỹỵ]/iu.test(
    text,
  );

const shortAnswer = String.raw`(NG|[A-H]|[TFYN]|True|False|Not Given)(?![\p{L}\d'])`;
const compact = new RegExp(
  String.raw`(\d{1,3})\s*[.):–-]?\s*${shortAnswer}`,
  "giu",
);
const listed = new RegExp(String.raw`^(?:${shortAnswer}[\s,;·|-]*){2,}$`, "u");

// Danh sách đáp án: "1. went", "1A 2C 3B", bảng số câu, hoặc "T F NG T"
function readKeyList(items: Item[]): Entry[] {
  const entries: Entry[] = [];
  const sections = createSections();
  let section = "";
  let last = 0;
  const enter = (heading: string) => {
    section = sections.enter(heading);
    last = 0;
  };
  const add = (label: string, rich: Rich, more: string[] = []) => {
    if (!rich.text.trim()) return;
    if (label === "1" && last > 1) section = sections.restart();
    last = Number(label) || last;
    entries.push({ section, label, rich: trim(rich), more });
  };

  function readLine(line: Rich) {
    let rich = trim(line);
    const heading = headingOf(rich.text);
    if (heading) {
      enter(heading);
      rich = trim(slice(rich, heading.length));
      const start = rich.text.match(/^[\s.:·–-]+/)?.[0].length ?? 0;
      rich = slice(rich, start);
    }
    const { text } = rich;
    if (listed.test(text.trim())) {
      [...text.matchAll(new RegExp(shortAnswer, "gu"))].forEach((match, i) =>
        add(
          `#${i + 1}`,
          slice(rich, match.index, match.index + match[0].length),
        ),
      );
      return;
    }
    const short = [...text.matchAll(compact)];
    if (short.length >= 2 && !/[\p{L}\d]/u.test(text.replace(compact, ""))) {
      for (const match of short) {
        const from = match.index + match[0].length - match[2].length;
        add(
          String(Number(match[1])),
          slice(rich, from, from + match[2].length),
        );
      }
      return;
    }
    // Nhiều câu trên một dòng, số câu phải tăng dần từng đơn vị
    const starts: { label: number; from: number; at: number }[] = [];
    const pattern = / [·•] /.test(text)
      ? /(^|[·•]\s*)(\d{1,3})(?:\s*[.):]\s*|\s+)/g
      : /(^|[\s·;,|•])(\d{1,3})\s*[.):]\s*/g;
    for (const match of text.matchAll(pattern)) {
      const label = Number(match[2]);
      if (
        starts.length === 0
          ? match.index === 0
          : label === starts.at(-1)!.label + 1
      ) {
        starts.push({
          label,
          at: match.index,
          from: match.index + match[0].length,
        });
      }
    }
    starts.forEach(({ label, from }, i) => {
      const part = slice(rich, from, starts[i + 1]?.at);
      const length = part.text.replace(/[\s·;,|•]+$/, "").length;
      add(String(label), slice(part, 0, length));
    });
  }

  for (const item of items) {
    if (!Array.isArray(item)) {
      const accepted = item.rich.text.match(/chấp nhận:?\s*(.+)/iu);
      if (accepted && !numbered.test(item.rich.text)) {
        entries.at(-1)?.more.push(accepted[1]);
      } else readLine(item.rich);
      continue;
    }
    item.forEach((row, r) => {
      const isNumber = ({ text }: Rich) => /^\s*\d{1,3}\s*[.)]?\s*$/.test(text);
      // Hàng số câu nằm trên hàng đáp án
      if (row.length > 1 && row.every(isNumber)) {
        const below = item[r + 1];
        if (below && !below.every(isNumber)) {
          row.forEach((cell, c) => {
            if (below[c]) add(String(parseInt(cell.text, 10)), below[c]);
          });
        }
        return;
      }
      if (r > 0 && item[r - 1].length > 1 && item[r - 1].every(isNumber))
        return;
      if (isNumber(row[0])) {
        const [first, ...others] = [...row.slice(1)].sort(
          (a, b) =>
            Number(isRed(b.marks[0] ?? "")) - Number(isRed(a.marks[0] ?? "")),
        );
        if (first) {
          const [line, ...notes] = splitLines(first);
          add(
            String(parseInt(row[0].text, 10)),
            line,
            notes
              .map(({ text }) => text.match(/chấp nhận:?\s*(.+)/iu)?.[1] ?? "")
              .filter(Boolean),
          );
          for (const other of others)
            add(String(parseInt(row[0].text, 10)), other);
        }
        return;
      }
      const named = row.findIndex(
        ({ text }) =>
          /^\s*[A-Z]{1,2}\d{1,2}\s*$/.test(text) ||
          ((headingOf(text) ?? "") === text.trim() && Boolean(text.trim())),
      );
      if (named >= 0 && named < row.length - 1) {
        enter(row[named].text.trim());
        readLine(row[row.length - 1]);
        return;
      }
      for (const cell of row)
        for (const line of splitLines(cell)) readLine(line);
    });
  }
  return entries;
}

// "(by the police)" là phần có cũng được, không có cũng được
function expandOptional(answer: string): string[] {
  const whole = answer.match(/^\(([^()]+)\)$/);
  if (whole) return [whole[1], answer];
  const match = answer.match(/\s?\(([^()]+)\)/);
  if (!match || answer.length > 500) return [answer];
  const before = answer.slice(0, match.index);
  const after = answer.slice(match.index! + match[0].length);
  const space = /^\s/.test(match[0]) ? " " : "";
  return [
    ...expandOptional(`${before}${after}`),
    ...expandOptional(`${before}${space}${match[1]}${after}`),
  ].slice(0, 4);
}

// Bỏ phần giải thích đi kèm, chỉ giữ lại đáp án
function cleanAnswer(rich: Rich): string {
  let part = trim(rich);
  const arrowAt = Math.max(
    ...["→", "=>", "⇒", "➔"].map((sign) => {
      const at = part.text.lastIndexOf(sign);
      return at < 0 ? -1 : at + sign.length;
    }),
  );
  if (arrowAt > 0) part = trim(slice(part, arrowAt));
  if (part.marks[0]) {
    // Đáp án được làm nổi, phần giải thích sau đó để chữ thường
    let end = 0;
    while (
      end < part.text.length &&
      (part.marks[end] || /\s/.test(part.text[end]))
    )
      end++;
    const tail = part.text.slice(end).trim();
    if (/^(?:[–—(-]|$)/.test(tail) || isVietnamese(tail))
      part = trim(slice(part, 0, end));
  }
  let text = part.text.split("\n")[0];
  text = text.replace(/\s+\(([^()]*)\)\s*$/, (whole, note) =>
    isVietnamese(note) ? "" : whole,
  );
  const dash = text.search(/\s[–—-]\s/);
  if (dash > 0 && isVietnamese(text.slice(dash))) text = text.slice(0, dash);
  return flat(text);
}

// Đáp án có hợp với câu không; không hợp thì thử nguồn khác
function fit({ input, prefix }: Found, text: string): string[] | null {
  const value = flat(text);
  if (!value || value.length > 1000) return null;
  if (input.kind === "choice") {
    const options = input.options ?? [];
    if (options.some((option) => option.text !== undefined)) {
      const letter = value.match(/^\(?([A-H])\)?(?![\p{L}\d'])/u)?.[1];
      const option =
        options.find((item) => item.value === letter) ??
        options.find(
          (item) => same(parseRich(item.text ?? "").text) === same(value),
        );
      return option ? [option.value] : null;
    }
    const truth = /^(?:not given|ng)\b/i.test(value)
      ? "NG"
      : /^(?:t|true|đúng)(?![\p{L}])/iu.test(value)
        ? "T"
        : /^(?:f|false|sai)(?![\p{L}])/iu.test(value)
          ? "F"
          : /^(?:y|yes)\b/i.test(value)
            ? "Y"
            : /^(?:n|no)\b/i.test(value)
              ? "N"
              : "";
    const option =
      options.find((item) => same(item.value) === same(value)) ??
      options.find(
        (item) =>
          truth &&
          /^(?:T|F|Y|N|NG|True|False|Yes|No)$/.test(item.value) &&
          (item.value === "NG" ? "NG" : item.value[0]) === truth,
      );
    return option ? [option.value] : null;
  }
  // Nghĩa tiếng Việt có nhiều cách ghi nên không chấm đúng sai
  if (isVietnamese(value)) return null;
  const accepted = value
    .split(/\s*\/\s*|\s+(?:hoặc)\s+/u)
    .map((part) => part.trim())
    .filter((part) => /[\p{L}\d]/u.test(part) || part === "Ø")
    .flatMap(expandOptional)
    .map(flat);
  if (accepted.length === 0) return null;
  if (prefix) {
    for (const answer of [...accepted]) {
      if (same(answer).startsWith(`${same(prefix)} `)) {
        accepted.push(answer.slice(flat(prefix).length).trim());
      }
    }
  }
  return [...new Set(accepted)].slice(0, 10);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Dò từng đoạn đề có chỗ trống trong file đáp án, xem ở đó điền chữ gì
function alignGaps(gaps: Gap[], lines: string[]) {
  const found = new Map<number, string>();
  const texts = lines.map(flat);
  for (const { parts, questions } of gaps) {
    const literal = parts.map((part) => flat(part.replace(/[→⇒➔]|=>/g, " ")));
    if (literal.join("").replace(/[^\p{L}]/gu, "").length < 10) continue;
    const pattern = new RegExp(
      literal
        .map(escape)
        .map((part, i) =>
          i === 0 ? part : `\\s*(?:→|=>|⇒|➔)?\\s*(.{1,400}?)\\s*${part}`,
        )
        .join("") + (literal.at(-1) ? "" : "$"),
      "iu",
    );
    for (let i = 0; i < texts.length; i++) {
      let match = texts[i].match(pattern);
      // Đáp án viết ở dòng ngay dưới câu hỏi
      if (
        !match &&
        !literal.at(-1) &&
        texts[i].endsWith(literal[0]) &&
        texts[i + 1]
      ) {
        match = [texts[i], texts[i + 1]] as RegExpMatchArray;
      }
      if (
        !match ||
        match.slice(1).some((answer) => new RegExp(BLANK).test(answer))
      )
        continue;
      questions.forEach((question, n) => {
        const answer = cleanAnswer(plain(match[n + 1]));
        if (answer && !found.has(question)) found.set(question, answer);
      });
      break;
    }
  }
  return found;
}

// Tìm trong file đáp án hàng có các ô giống hệt, rồi lấy chữ ở cột cần điền
function findFilledCell(
  { cells, column }: NonNullable<Found["row"]>,
  items: Item[],
) {
  if (!cells.some((cell) => cell && /\p{L}{2}/u.test(cell))) return;
  for (const item of items) {
    if (!Array.isArray(item)) continue;
    for (const row of item) {
      if (
        row.length === cells.length &&
        row[column].text &&
        !new RegExp(BLANK).test(row[column].text) &&
        cells.every((cell, i) => !cell || same(cell) === same(row[i].text))
      ) {
        return cleanAnswer(row[column]);
      }
    }
  }
}

export function buildWorksheet(
  questionFile: DocBlock[],
  keyFile?: DocBlock[],
): Worksheet {
  const main = parseSheet(questionFile);
  const { found } = main;
  // Quá nhiều câu thì không nhận, khỏi mất công dò đáp án
  if (found.length > MAX_SHEET_QUESTIONS) keyFile = undefined;
  const keyItems = [...main.rest, ...(keyFile ? toItems(keyFile) : [])];
  const entries = readKeyList(keyItems);
  const keySheet = keyFile
    ? parseSheet(keyFile).found.filter((item) => item.own)
    : [];
  const aligned = alignGaps(
    found.length > MAX_SHEET_QUESTIONS ? [] : main.gaps,
    keyItems
      .flatMap((item) =>
        Array.isArray(item) ? item.flat().flatMap(splitLines) : [item.rich],
      )
      .map(({ text }) => text),
  );

  // Câu không trùng số thì không cần biết tên phần
  const count = new Map<string, number>();
  for (const { label } of found) count.set(label, (count.get(label) ?? 0) + 1);
  const known = new Set(found.map(({ section }) => sectionKey(section)));
  const inSection = (question: Found, section: string) =>
    sectionKey(section) === sectionKey(question.section) ||
    (count.get(question.label) === 1 && !known.has(sectionKey(section)));

  const key = found.map((question, index): KeyItem => {
    const { section, label } = question;
    const candidates: string[] = [];
    if (question.own) candidates.push(question.own);
    const gap = aligned.get(index);
    if (gap) candidates.push(gap);
    const filled = question.row && findFilledCell(question.row, keyItems);
    if (filled) candidates.push(filled);

    // Câu có nhiều chỗ trống: "2a" lấy phần đầu của đáp án câu 2
    const [, base, letter] = label.match(/^(\d+)([a-z])$/) ?? [];
    const siblings = base
      ? found.filter(
          (item) =>
            item.section === section &&
            new RegExp(`^${base}[a-z]$`).test(item.label),
        ).length
      : 1;
    const position = found
      .slice(0, index + 1)
      .filter((item) => item.section === section).length;
    const total = found.filter((item) => item.section === section).length;

    for (const entry of entries) {
      if (entry.label.startsWith("#")) {
        const size = entries.filter(
          (item) =>
            item.section === entry.section && item.label.startsWith("#"),
        ).length;
        if (
          sectionKey(entry.section) === sectionKey(section) &&
          size === total &&
          entry.label === `#${position}`
        ) {
          candidates.push(entry.rich.text);
        }
        continue;
      }
      if (!inSection(question, entry.section)) continue;
      if (entry.label === label) {
        candidates.push([cleanAnswer(entry.rich), ...entry.more].join(" / "));
      } else if (base && entry.label === base) {
        const parts = cleanAnswer(entry.rich)
          .split(/\s*(?:[|;…]|\.{3})\s*|\s+[–-]\s+|,\s+/)
          .filter(Boolean);
        if (parts.length === siblings)
          candidates.push(parts[letter.charCodeAt(0) - 97]);
      }
    }
    const twin = keySheet.find(
      (item) => item.label === label && inSection(question, item.section),
    );
    if (twin?.own) candidates.push(twin.own);

    // Chữ có sẵn ngay trong hàng đó thì không phải đáp án
    const given = new Set(
      question.row?.cells.map((cell) =>
        same((cell ?? "").replace(numbered, "")),
      ),
    );
    for (const candidate of candidates) {
      if (given.has(same(candidate)) && question.input.kind !== "choice")
        continue;
      const accepted = fit(question, candidate);
      if (accepted) return { section, label, accepted };
    }
    return { section, label, accepted: [] };
  });

  return {
    sheet: { blocks: main.blocks, inputs: found.map(({ input }) => input) },
    key,
    hasPictures: main.blocks.some((block) =>
      typeof block === "string"
        ? block.includes("[hình]")
        : block.some((row) => row.some((cell) => cell.includes("[hình]"))),
    ),
  };
}

// Từng bài nghe, bài đọc của đề, mỗi bài là một đề nhỏ. first, firstBlock: số thứ tự câu đầu
// và đoạn đầu của bài trong cả đề. Đề không chia nhiều bài thì cả đề là một bài.
export type Exercise = {
  kind: string;
  title: string;
  sheet: Sheet | null;
  first: number;
  count: number;
  firstBlock: number;
  audio?: string;
};
export function sheetExercises(
  sheet: Sheet,
  skill = "",
): (Exercise & { sheet: Sheet })[] {
  if (!sheet.exercises) {
    return [
      {
        kind: skill,
        title: "",
        sheet,
        first: 0,
        count: sheet.inputs.length,
        firstBlock: 0,
      },
    ];
  }
  let first = 0;
  let firstBlock = 0;
  return sheet.exercises.map(({ kind, title, blocks, questions, audio }) => {
    const exercise = {
      kind,
      title,
      audio,
      first,
      count: questions,
      firstBlock,
      sheet: {
        blocks: sheet.blocks.slice(firstBlock, firstBlock + blocks),
        inputs: sheet.inputs.slice(first, first + questions),
      },
    };
    first += questions;
    firstBlock += blocks;
    return exercise;
  });
}

// Bài không làm trên web thì không có đề, chỉ có phiếu trả lời
export const exercisesOf = (assignment: {
  skill: string;
  sheet: Sheet | null;
  questions: unknown[];
}): Exercise[] =>
  assignment.sheet
    ? sheetExercises(assignment.sheet, assignment.skill)
    : [
        {
          kind: assignment.skill,
          title: "",
          sheet: null,
          first: 0,
          count: assignment.questions.length,
          firstBlock: 0,
        },
      ];

// Giáo viên sửa đáp án: nhiều đáp án đúng cách nhau bằng dấu /
export function parseAccepted(input: SheetInput, text: string) {
  if (input.kind === "choice") return text ? [text] : [];
  return text
    .split("/")
    .map((part) => part.trim())
    .filter((part) => /[^\s.,;:!?]/u.test(part))
    .slice(0, 20);
}

// Mỗi đoạn, mỗi ô bảng kèm số thứ tự của câu đầu tiên trong đó
export type Placed = { text: string; start: number };
export function placeQuestions({ blocks }: Sheet): (Placed | Placed[][])[] {
  let total = 0;
  const place = (text: string) => {
    const start = total;
    total += text.split(SLOT).length - 1;
    return { text, start };
  };
  return blocks.map((block) =>
    typeof block === "string"
      ? place(block)
      : block.map((row) => row.map((cell) => place(cell))),
  );
}

// Tách bài đọc khỏi câu hỏi để đặt hai bên màn hình. Mỗi phần gồm số thứ tự các đoạn của
// bài đọc (trống nếu không có) và của những câu hỏi đi kèm.
export type SheetPart = { passage: number[]; questions: number[] };
const PROSE_WORDS = 20;
const PASSAGE_WORDS = 120;

export function splitPassages({ blocks }: Sheet): SheetPart[] {
  const texts = blocks.map((block) =>
    typeof block === "string" ? block.replace(/<[^<>]*>/g, "").trim() : null,
  );
  const hasSlot = blocks.map((block) => blockText(block).includes(SLOT));
  const wordsIn = (text: string) => text.split(/\s+/).length;
  // Bắt đầu phần câu hỏi: bảng, ô trả lời, "Exercise 2", "Question 5", "H7.", "3."
  const isQuestion = (index: number) => {
    const text = texts[index];
    return (
      text === null ||
      hasSlot[index] ||
      /^(exercise|bài|task|questions?|câu|part|section|phần)\s*\d/i.test(
        text,
      ) ||
      /^([A-Z]?\d{1,3})[.):]\s/.test(text) ||
      /^(read the|do the following|mark the|choose|answer the|decide)\b/i.test(
        text,
      )
    );
  };

  const parts: SheetPart[] = [{ passage: [], questions: [] }];
  for (let i = 0; i < blocks.length;) {
    let end = i;
    let words = 0;
    while (end < blocks.length && !isQuestion(end)) {
      const length = wordsIn(texts[end]!);
      if (length >= PROSE_WORDS) words += length;
      end++;
    }
    const current = parts[parts.length - 1];
    if (words < PASSAGE_WORDS || !hasSlot.includes(true, end)) {
      current.questions.push(i);
      i++;
      // Đoạn ngắn thì cả đoạn thuộc phần câu hỏi, khỏi xét lại từng dòng
      while (i < end) current.questions.push(i++);
      continue;
    }
    // Lời dẫn và tên bài nằm ngay trên bài đọc thì đi theo bài đọc
    let start = current.questions.length;
    while (start > 0) {
      const index = current.questions[start - 1];
      const text = texts[index];
      if (text === null || hasSlot[index]) break;
      if (/^(question|câu|\(?\d|[A-Ea-e]\.\s)/i.test(text)) break;
      start--;
    }
    const lead = current.questions.splice(start);
    const passage = [...lead];
    while (i < end) passage.push(i++);
    // Hai bài đọc liền nhau thì để chung một bên
    if (current.passage.length > 0 && current.questions.length === 0) {
      current.passage.push(...passage);
    } else parts.push({ passage, questions: [] });
  }
  return parts.filter(
    ({ passage, questions }) => passage.length + questions.length > 0,
  );
}

const blockText = (block: DocBlock) =>
  typeof block === "string" ? block : block.flat().join(" ");

// ===== Gạch chân dẫn chứng của lời giải =====
export type Evidence = { quote: string; label: string };

// Chữ để so khớp: không phân biệt hoa thường, kiểu dấu nháy, gạch nối, khoảng trắng.
// at[i] là vị trí của ký tự thứ i trong chữ gốc.
function looseText(text: string) {
  let loose = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let char = text[i].toLowerCase();
    if (/[“”"«»]/.test(char)) continue;
    if (/[‘’`]/.test(char)) char = "'";
    if (/[–—]/.test(char)) char = "-";
    if (/\s/.test(char)) {
      if (loose === "" || loose.endsWith(" ")) continue;
      char = " ";
    }
    // Vài chữ hoa đổi sang chữ thường thành hai ký tự
    for (const unit of char) {
      loose += unit;
      for (let n = 0; n < unit.length; n++) at.push(i);
    }
  }
  return { loose, at };
}

// Trả về đề có thêm <e>dẫn chứng</e><q>Q1</q>, và số thứ tự các dẫn chứng không tìm thấy.
// Dẫn chứng có dấu ... ở giữa thì gạch chân từng phần.
export function markEvidence(
  blocks: DocBlock[],
  evidence: { quote: string; label: string; within: number[] }[],
): { blocks: DocBlock[]; missing: number[] } {
  type Cell = {
    block: number;
    rich: Rich;
    loose: string;
    at: number[];
    underlined: boolean[];
    labels: Map<number, string[]>;
  };
  const cells = blocks.map((block, index) => {
    const read = (text: string): Cell => {
      const rich = parseRich(text);
      return {
        block: index,
        rich,
        ...looseText(rich.text),
        underlined: [],
        labels: new Map(),
      };
    };
    return typeof block === "string"
      ? [[read(block)]]
      : block.map((row) => row.map(read));
  });

  const missing: number[] = [];
  evidence.forEach(({ quote, label, within }, index) => {
    const parts = quote
      .split(/\s*(?:\.{3,}|…|\[…\])\s*/)
      .map((part) =>
        looseText(part).loose.replace(/^[\s.,;:]+|[\s.,;:]+$/g, ""),
      )
      .filter((part) => /[\p{L}\p{N}]/u.test(part));
    if (parts.length === 0) return;
    let last: { cell: Cell; end: number } | undefined;
    for (const part of parts) {
      const cell = within
        .flatMap((block) => cells[block].flat())
        .find((item) => item.loose.includes(part));
      if (!cell) continue;
      const from = cell.loose.indexOf(part);
      const start = cell.at[from];
      let end = cell.at[from + part.length - 1] + 1;
      // Dấu câu và dấu nháy đóng nằm ngay sau thì gạch chân luôn
      while (/[.,;:!?”"’)]/.test(cell.rich.text[end] ?? "")) end++;
      for (let i = start; i < end; i++) cell.underlined[i] = true;
      last = { cell, end };
    }
    if (!last) {
      missing.push(index);
      return;
    }
    const { labels } = last.cell;
    labels.set(last.end, [...(labels.get(last.end) ?? []), label]);
  });

  const write = ({ rich, underlined, labels }: Cell) => {
    if (labels.size === 0 && underlined.length === 0) return toMarked(rich);
    const stops = new Set([0, rich.text.length, ...labels.keys()]);
    for (let i = 1; i < rich.text.length; i++) {
      if (Boolean(underlined[i]) !== Boolean(underlined[i - 1])) stops.add(i);
    }
    const order = [...stops].sort((a, b) => a - b);
    return order
      .map((start, i) => {
        const tag = labels.has(start)
          ? labels
              .get(start)!
              .map((label) => `<q>${label}</q>`)
              .join("")
          : "";
        const end = order[i + 1];
        if (end === undefined) return tag;
        const part = toMarked(slice(rich, start, end));
        return tag + (underlined[start] ? `<e>${part}</e>` : part);
      })
      .join("");
  };
  return {
    blocks: cells.map((rows, index) =>
      typeof blocks[index] === "string"
        ? write(rows[0][0])
        : rows.map((row) => row.map(write)),
    ),
    missing,
  };
}

// Tìm dẫn chứng của từng câu: trong bài đọc đi kèm câu đó trước, rồi mới tới bài khác
export function markSheet(sheet: Sheet, evidence: Evidence[]) {
  const parts = splitPassages(sheet);
  const placed = placeQuestions(sheet);
  const all = parts.flatMap((part) => part.passage);
  const partOf = evidence.map(() => 0);
  parts.forEach(({ questions }, part) => {
    for (const block of questions) {
      for (const { text, start } of [placed[block]].flat(2)) {
        const count = text.split(SLOT).length - 1;
        for (let i = 0; i < count; i++) partOf[start + i] = part;
      }
    }
  });
  const { blocks, missing } = markEvidence(
    sheet.blocks,
    evidence.map((item, index) => ({
      ...item,
      within: [...(parts[partOf[index]]?.passage ?? []), ...all],
    })),
  );
  return { sheet: { ...sheet, blocks }, missing };
}

// Web nhận nhầm: bỏ câu đó đi, chỗ trả lời trở lại thành chữ bình thường
export function removeQuestion(
  { sheet, key, hasPictures }: Worksheet,
  index: number,
): Worksheet {
  const { options } = sheet.inputs[index];
  const text = options?.some((option) => option.text !== undefined)
    ? options.map((option) => `${option.value}. ${option.text}`).join("\n")
    : options
      ? `(${options.map((option) => option.value).join(" / ")})`
      : "______";
  let seen = 0;
  let end = 0;
  const exercises = sheet.exercises?.map((exercise) => {
    const start = end;
    end += exercise.questions;
    return index >= start && index < end
      ? { ...exercise, questions: exercise.questions - 1 }
      : exercise;
  });
  const replace = (part: string) =>
    part.replaceAll(SLOT, () => (seen++ === index ? text : SLOT));
  return {
    sheet: {
      blocks: sheet.blocks.map((block) =>
        typeof block === "string"
          ? replace(block)
          : block.map((row) => row.map(replace)),
      ),
      inputs: sheet.inputs.filter((_, i) => i !== index),
      ...(exercises && { exercises }),
    },
    key: key.filter((_, i) => i !== index),
    hasPictures,
  };
}
