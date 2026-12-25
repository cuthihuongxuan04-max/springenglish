import { findSound } from "@/lib/ipa";

// Lớp THCS: bài luyện theo Unit và chuyên đề, web tự chấm

export const gradeLabels: Record<string, string> = { 9: "THCS, lớp 9" };
export const UNITS = Array.from({ length: 12 }, (_, index) => index + 1);

export const partLabels: Record<string, string> = {
  stress: "Trọng âm",
  sound: "Phát âm",
  vocab: "Từ vựng",
  grammar: "Ngữ pháp",
};

export type Kind =
  | "stress"
  | "sound"
  | "match"
  | "collocation"
  | "preposition"
  | "vocab_mcq"
  | "synonym"
  | "grammar_mcq"
  | "fix"
  | "written";
type Format = "choice" | "match" | "collocation" | "fill" | "fix" | "write";

export const kinds: Record<
  Kind,
  { label: string; part: string; format: Format }
> = {
  stress: { label: "Trọng âm", part: "stress", format: "choice" },
  sound: { label: "Phát âm", part: "sound", format: "choice" },
  match: { label: "Nối từ với nghĩa", part: "vocab", format: "match" },
  collocation: {
    label: "Collocation (Cụm cố định)",
    part: "vocab",
    format: "collocation",
  },
  preposition: { label: "Điền giới từ", part: "vocab", format: "fill" },
  vocab_mcq: { label: "Trắc nghiệm từ vựng", part: "vocab", format: "choice" },
  synonym: {
    label: "Từ đồng nghĩa, trái nghĩa",
    part: "vocab",
    format: "choice",
  },
  grammar_mcq: {
    label: "Trắc nghiệm ngữ pháp",
    part: "grammar",
    format: "choice",
  },
  fix: { label: "Tìm lỗi sai và sửa", part: "grammar", format: "fix" },
  written: { label: "Tự luận ngữ pháp", part: "grammar", format: "write" },
};
export const kindList = Object.keys(kinds) as Kind[];

export function isKind(value: unknown): value is Kind {
  return typeof value === "string" && Object.hasOwn(kinds, value);
}

export function parsePart(value: unknown) {
  return typeof value === "string" && Object.hasOwn(partLabels, value)
    ? value
    : undefined;
}

export function parseUnit(value: unknown) {
  return UNITS.find((unit) => String(unit) === value);
}

export type UnitTopic = { id: string; name: string };
export type UnitQuestion = { label: string; text: string; options: string[] };
// wrong: vị trí các từ sai trong câu, chỉ có ở bài sửa lỗi
// ipa: âm của phần gạch chân ở A, B, C, D, chỉ có ở bài phát âm và không bắt buộc
// explain: lời giải thích của giáo viên, không bắt buộc
export type UnitKey = {
  accepted: string[];
  wrong?: number[];
  ipa?: string[];
  explain?: string;
};
export type UnitAnswer = string | { word: number | null; fix: string };
// Một câu đứng riêng, tách khỏi bài. Bài nối đã được đổi thành câu trắc nghiệm.
export type UnitItem = {
  exercise_id: string;
  item: number;
  unit: number | null;
  topic: string | null;
  kind: Kind;
  question: UnitQuestion;
};
export type UnitMarks = {
  score: number;
  correct: number;
  seconds: number;
  marks: boolean[];
  key: UnitKey[];
};
export type UnitResult = {
  student_id: string;
  attempts: number;
  first_score: number;
  first_seconds: number;
  first_at: string;
  best_score: number;
};

// late, missing: tên các bài nộp muộn và các bài quá hạn chưa làm
export type UnitSummary = {
  total: number;
  done: number;
  average: number | null;
  seconds: number;
  late: string[];
  missing: string[];
};

export const splitWords = (text: string) => text.split(/\s+/u).filter(Boolean);
export const optionLetter = (index: number) => "ABCD"[index];

// Phần gạch chân được ghi trong ngoặc vuông: work[ed]
export function splitUnderlined(text: string) {
  return text
    .split(/(\[[^[\]]+\])/u)
    .filter(Boolean)
    .map((part) =>
      /^\[[^[\]]+\]$/u.test(part)
        ? { text: part.slice(1, -1), underlined: true }
        : { text: part, underlined: false },
    );
}

const MAX_QUESTIONS = 100;
const questionStart =
  /^(?:(?:câu|question)\s*)?(\d{1,3})\s*[.):](?!\d)\s*(.*)$/iu;
const optionsPattern =
  /^([\s\S]*?)(?:^|\s)A\s*[.)]\s*([\s\S]+?)\s+B\s*[.)]\s*([\s\S]+?)\s+C\s*[.)]\s*([\s\S]+?)(?:\s+D\s*[.)]\s*([\s\S]+?))?$/u;
const letterKey = /(\d{1,3})\s*[.):-]?\s*([A-D])(?![\p{L}\d])/giu;
const keyHeading = /^(?:đáp án|key|answers?|answer key)\s*:?$/iu;
// Word hay tự đổi -> thành mũi tên; \uF0E0 là mũi tên của font Wingdings
const arrow = /\s*(?:->|=>|=|→|⇒|\uF0E0)\s*/u;

const clean = (text: string) => text.replace(/\s+/gu, " ").trim();
const alternatives = (text: string) =>
  text
    .split("/")
    .map(clean)
    .filter((part) => /[\p{L}\d]/u.test(part));

function lines(text: string) {
  return text
    .normalize("NFC")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseKeyLines(text: string) {
  const answers = new Map<string, string>();
  let error: string | undefined;
  const add = (label: string, answer: string) => {
    if (answers.has(label)) error ??= `Đáp án câu ${label} bị ghi hai lần.`;
    answers.set(label, answer);
  };

  const rows = lines(text).filter((line) => !keyHeading.test(line));
  const joined = rows.join("\n");
  if (/^[\s,;|]*$/u.test(joined.replace(letterKey, ""))) {
    for (const [, label, letter] of joined.matchAll(letterKey)) {
      add(String(Number(label)), letter.toUpperCase());
    }
    return { answers, error };
  }
  // "1. in  2. on" trên cùng một dòng
  for (const row of joined
    .replace(/\s+(?=\d{1,3}\s*[.)]\s+\D)/gu, "\n")
    .split("\n")) {
    const match = row.match(/^(?:câu\s*)?(\d{1,3})\s*[.):-]?\s*(.+)$/iu);
    if (match) add(String(Number(match[1])), clean(match[2]));
    else error ??= `Dòng đáp án "${row}" chưa có số câu ở đầu.`;
  }
  return { answers, error };
}

// Bài phát âm: "1B /t/ /d/ /t/ /t/". Tách phần âm ra, còn lại là đáp án như thường
function splitSounds(text: string) {
  const sounds = new Map<string, string[]>();
  const rest = text.replace(
    /(\d{1,3})(\s*[.):-]?\s*[A-D])((?:[\s,;]*\/[^/\n]+\/)+)/giu,
    (_, label: string, letter: string, list: string) => {
      sounds.set(
        String(Number(label)),
        [...list.matchAll(/\/([^/\n]+)\//gu)].map((match) => match[1]),
      );
      return `${label}${letter} `;
    },
  );
  return { sounds, rest };
}

// Bỏ dấu câu hai đầu để "school." vẫn khớp với "school"
const bareWord = (word: string) =>
  word.toLowerCase().replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "");

function findWords(sentence: string, phrase: string) {
  const words = splitWords(sentence).map(bareWord);
  const target = splitWords(phrase).map(bareWord).filter(Boolean);
  const found = new Set<number>();
  if (target.length === 0) return [];
  words.forEach((_, start) => {
    if (target.every((word, offset) => words[start + offset] === word)) {
      target.forEach((__, offset) => found.add(start + offset));
    }
  });
  return [...found];
}

type Parsed = {
  intro: string;
  questions: UnitQuestion[];
  key: UnitKey[];
  error?: string;
};

function parseMatch(text: string): Parsed {
  const questions: UnitQuestion[] = [];
  const key: UnitKey[] = [];
  let error: string | undefined;
  for (const line of lines(text)) {
    const row = line.replace(/^\d{1,3}\s*[.)]\s*/u, "");
    const match =
      row.match(/^(.+?)\s*=\s*(.+)$/u) ??
      row.match(/^(.+?)\t+(.+)$/u) ??
      row.match(/^(.+?)\s*:\s*(.+)$/u) ??
      row.match(/^(.+?)\s+[-–]\s+(.+)$/u);
    if (!match) {
      error ??= `Dòng "${line}" chưa có dấu = giữa từ và nghĩa.`;
      continue;
    }
    questions.push({
      label: String(questions.length + 1),
      text: clean(match[1]),
      options: [],
    });
    key.push({ accepted: [clean(match[2])] });
  }
  if (questions.length === 1) error ??= "Bài nối cần ít nhất 2 từ.";
  return { intro: "", questions, key, error };
}

// "take + notes = ghi chép". Mỗi cụm là hai câu: nửa đầu nối động từ với danh từ,
// nửa sau nối cả cụm với nghĩa. Đề chỉ ghi động từ để không lộ đáp án.
function parseCollocations(text: string): Parsed {
  const verbs: string[] = [];
  const nouns: string[] = [];
  const meanings: string[] = [];
  let error: string | undefined;
  for (const line of lines(text)) {
    const match = line
      .replace(/^\d{1,3}\s*[.)]\s*/u, "")
      .match(/^(.+?)\s*\+\s*(.+?)\s*=\s*(.+)$/u);
    if (!match) {
      error ??= `Dòng "${line}" cần ghi dạng: động từ + danh từ = nghĩa.`;
      continue;
    }
    verbs.push(clean(match[1]));
    nouns.push(clean(match[2]));
    meanings.push(clean(match[3]));
  }
  if (verbs.length === 1) error ??= "Bài nối cần ít nhất 2 cụm từ.";
  for (const list of [verbs, nouns, meanings]) {
    const repeated = list.find((item, index) => list.indexOf(item) !== index);
    if (repeated) error ??= `"${repeated}" bị ghi hai lần.`;
  }
  return {
    intro: "",
    questions: [...verbs, ...verbs].map((verb, index) => ({
      label: String(index + 1),
      text: verb,
      options: [],
    })),
    key: [...nouns, ...meanings].map((answer) => ({ accepted: [answer] })),
    error,
  };
}

// Mỗi lời giải thích bắt đầu bằng số câu và có thể dài nhiều dòng
function addExplanations(
  { questions, key }: Parsed,
  text: string,
  fail: (message: string) => void,
) {
  const notes = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of lines(text)) {
    const start = line.match(questionStart);
    if (start) {
      const label = String(Number(start[1]));
      current = notes.get(label) ?? [];
      notes.set(label, current);
      if (start[2]) current.push(start[2]);
    } else if (current) {
      current.push(line);
    } else {
      fail("Mỗi lời giải thích cần bắt đầu bằng số câu, ví dụ 1.");
    }
  }
  for (const [label, rows] of notes) {
    const index = questions.findIndex((question) => question.label === label);
    const explain = rows.join("\n");
    if (index === -1) {
      if (questions.length > 0) {
        fail(`Giải thích có câu ${label} nhưng đề thì không.`);
      }
    } else if (explain.length > 2000) {
      fail(`Giải thích câu ${label} dài quá 2000 ký tự.`);
    } else if (explain) {
      key[index].explain = explain;
    }
  }
}

// Đọc đề và đáp án giáo viên dán vào. Dòng nằm trên câu đầu tiên là yêu cầu của bài.
export function parseExercise(
  kind: Kind,
  text: string,
  keyText: string,
  explainText = "",
): Parsed {
  const { format } = kinds[kind];
  const result: Parsed =
    format === "match"
      ? parseMatch(text)
      : format === "collocation"
        ? parseCollocations(text)
        : { intro: "", questions: [], key: [] };
  const fail = (message: string) => {
    result.error ??= message;
  };

  if (format !== "match" && format !== "collocation") {
    const intro: string[] = [];
    const blocks: { label: string; lines: string[] }[] = [];
    for (const line of lines(text)) {
      const start = line.match(questionStart);
      if (start) {
        blocks.push({ label: String(Number(start[1])), lines: [start[2]] });
      } else if (blocks.length > 0) {
        blocks[blocks.length - 1].lines.push(line);
      } else {
        intro.push(line);
      }
    }
    result.intro = intro.join("\n");
    if (blocks.length === 0 && intro.length > 0) {
      fail("Chưa thấy câu nào. Mỗi câu cần bắt đầu bằng số, ví dụ 1.");
    }

    const { sounds, rest } =
      kind === "sound"
        ? splitSounds(keyText)
        : { sounds: new Map<string, string[]>(), rest: keyText };
    const { answers, error } = parseKeyLines(rest);
    if (blocks.length > 0 && error) fail(error);
    const seen = new Set<string>();

    for (const { label, lines: rows } of blocks) {
      if (seen.has(label)) fail(`Có hai câu cùng số ${label}.`);
      seen.add(label);
      const answer = answers.get(label);
      const body = rows.join("\n").trim();
      let question: UnitQuestion = {
        label,
        // Bài tự luận hay có câu gốc và phần gợi ý ở dòng dưới
        text:
          format === "write"
            ? rows.map(clean).filter(Boolean).join("\n")
            : clean(body),
        options: [],
      };
      let key: UnitKey = { accepted: [] };

      if (format === "choice") {
        const match = body.match(optionsPattern);
        if (match) {
          question = {
            label,
            text: clean(match[1]),
            options: match.slice(2).filter(Boolean).map(clean),
          };
        } else {
          fail(`Câu ${label} chưa đủ các lựa chọn A, B, C, D.`);
        }
        const letter = answer
          ?.toUpperCase()
          .match(/^([A-D])(?![\p{L}\d])/u)?.[1];
        if (
          letter &&
          match &&
          "ABCD".indexOf(letter) >= question.options.length
        ) {
          fail(`Câu ${label} không có lựa chọn ${letter}.`);
        }
        if (letter) key = { accepted: [letter] };
        const typed = sounds.get(label);
        if (typed) {
          const ipa = typed.map(findSound);
          const unknown = ipa.indexOf(null);
          if (unknown !== -1) {
            fail(
              `Câu ${label}: âm /${typed[unknown]}/ không có trong bảng IPA.`,
            );
          } else if (match && ipa.length !== question.options.length) {
            fail(
              `Câu ${label} cần đủ ${question.options.length} âm, theo thứ tự ${question.options.map((_, place) => optionLetter(place)).join(", ")}.`,
            );
          }
          key.ipa = ipa.map((symbol) => symbol ?? "");
        }
      } else if (!question.text) {
        fail(`Câu ${label} chưa có nội dung.`);
      } else if (format === "fill" || format === "write") {
        key = { accepted: alternatives(answer ?? "") };
      } else if (answer) {
        const [wrong, ...fixes] = answer.split(arrow);
        const found = findWords(question.text, wrong);
        if (fixes.length !== 1) {
          fail(`Đáp án câu ${label} cần ghi dạng: từ sai -> từ đúng.`);
        } else if (found.length === 0) {
          fail(`Câu ${label} không có chữ "${clean(wrong)}" như trong đáp án.`);
        }
        key = { accepted: alternatives(fixes[0] ?? ""), wrong: found };
      }
      if (key.accepted.length === 0) fail(`Câu ${label} chưa có đáp án.`);
      result.questions.push(question);
      result.key.push(key);
    }
    for (const label of answers.keys()) {
      if (blocks.length > 0 && !seen.has(label)) {
        fail(`Đáp án có câu ${label} nhưng đề thì không.`);
      }
    }
  }

  addExplanations(result, explainText, fail);
  if (result.questions.length === 0) fail("Bạn chưa nhập đề bài.");
  if (result.questions.length > MAX_QUESTIONS) {
    fail(`Mỗi bài có tối đa ${MAX_QUESTIONS} câu.`);
  }
  return result;
}

// Ghi lại thành chữ để giáo viên sửa
export function formatExercise(
  kind: Kind,
  intro: string,
  questions: UnitQuestion[],
  key: UnitKey[],
) {
  const { format } = kinds[kind];
  const explain = questions
    .flatMap((item, index) =>
      key[index]?.explain ? [`${item.label}. ${key[index].explain}`] : [],
    )
    .join("\n");
  if (format === "match") {
    return {
      explain,
      text: questions
        .map((item, index) => `${item.text} = ${key[index]?.accepted[0] ?? ""}`)
        .join("\n"),
      key: "",
    };
  }
  if (format === "collocation") {
    const half = questions.length / 2;
    return {
      explain,
      text: questions
        .slice(0, half)
        .map(
          (item, index) =>
            `${item.text} + ${key[index]?.accepted[0] ?? ""} = ${key[index + half]?.accepted[0] ?? ""}`,
        )
        .join("\n"),
      key: "",
    };
  }
  return {
    explain,
    text: [
      ...(intro ? [intro] : []),
      ...questions.map((item) =>
        [
          `${item.label}. ${item.text}`.trim(),
          ...item.options.map(
            (option, index) => `${optionLetter(index)}. ${option}`,
          ),
        ].join("\n"),
      ),
    ].join("\n"),
    key: questions
      .map((item, index) => {
        const { accepted = [], wrong = [], ipa = [] } = key[index] ?? {};
        if (format === "choice") {
          return [
            `${item.label}${accepted[0] ?? ""}`,
            ...ipa.map((symbol) => `/${symbol}/`),
          ].join(" ");
        }
        const answer = accepted.join(" / ");
        if (format === "fill" || format === "write") {
          return `${item.label}. ${answer}`;
        }
        // Từ sai lặp lại nhiều lần trong câu thì chỉ ghi một lần
        const words = splitWords(item.text);
        const end = wrong.findIndex(
          (place, order) => order > 0 && place !== wrong[order - 1] + 1,
        );
        const phrase = wrong
          .slice(0, end === -1 ? undefined : end)
          .map((place) => words[place])
          .join(" ")
          .replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "");
        return `${item.label}. ${phrase} -> ${answer}`;
      })
      .join(format === "choice" && !key.some((item) => item.ipa) ? " " : "\n"),
  };
}

// Trong lời giải thích, dòng bắt đầu bằng "Dịch:" là bản dịch của cả câu,
// dòng "Nghĩa:" là nghĩa của các đáp án A, B, C, D, ngăn nhau bằng dấu " / "
export function splitExplain(explain = "") {
  const translation: string[] = [];
  const notes: string[] = [];
  let meanings: string[] = [];
  for (const line of explain.split("\n").filter(Boolean)) {
    const match = line.match(/^(?:dịch|dịch nghĩa|dịch câu)\s*:\s*(.+)$/iu);
    const options = line.match(/^nghĩa\s*:\s*(.+)$/iu);
    if (match) translation.push(match[1]);
    else if (options) meanings = options[1].split(/\s+\/\s+/);
    else notes.push(line);
  }
  return {
    translation: translation.join("\n"),
    notes: notes.join("\n"),
    meanings,
  };
}

// Các câu tiếng Anh trọn vẹn mà giáo viên chưa ghi bản dịch
export function missingTranslations(
  kind: Kind,
  questions: UnitQuestion[],
  key: UnitKey[],
) {
  if (["match", "collocation"].includes(kinds[kind].format)) return [];
  return questions
    .filter(
      ({ text }, index) =>
        splitWords(text).length >= 3 &&
        !splitExplain(key[index]?.explain).translation,
    )
    .map(({ label }) => label);
}

// Chỗ trống trong câu: ___ hoặc dấu chấm dài
export const blankPattern = /_{2,}|…+|\.{4,}/u;

// Đáp án viết đầy đủ để học sinh xem sau khi nộp
export function fullAnswer(kind: Kind, question: UnitQuestion, key: UnitKey) {
  const { format } = kinds[kind];
  const answer = key.accepted.join(" / ");
  if (format === "choice") {
    const option = question.options["ABCD".indexOf(answer)] ?? "";
    return `${answer}. ${option}`;
  }
  if (format === "match" || format === "collocation") {
    return `${question.text} = ${answer}`;
  }
  if (format === "fill" || format === "write") {
    const parts = question.text.split(blankPattern);
    // Có câu gốc ở dòng trên thì chỉ ghép dòng có chỗ trống
    const before = parts[0].split("\n").at(-1);
    return parts.length === 2
      ? `${answer}\n${before}[${key.accepted[0]}]${parts[1]}`
      : answer;
  }
  const words = splitWords(question.text);
  const wrong = key.wrong ?? [];
  const phrase = wrong.map((place) => words[place]);
  // Các từ sai không liền nhau là một từ lặp lại, sửa chỗ nào cũng được
  if (
    wrong.some((place, order) => order > 0 && place !== wrong[order - 1] + 1)
  ) {
    return answer;
  }
  const before = phrase[0]?.match(/^[^\p{L}\d]*/u)?.[0] ?? "";
  const after = phrase.at(-1)?.match(/[^\p{L}\d]*$/u)?.[0] ?? "";
  const fixed = [
    ...words.slice(0, wrong[0]),
    `${before}[${key.accepted[0]}]${after}`,
    ...words.slice(wrong[0] + wrong.length),
  ].join(" ");
  return `${phrase.join(" ").slice(before.length, after ? -after.length : undefined)} → ${answer}\n${fixed}`;
}

// Đáp án của một câu đứng riêng
export function itemAnswer({ kind, question }: UnitItem, key: UnitKey) {
  return ["match", "collocation"].includes(kinds[kind].format)
    ? key.accepted[0]
    : fullAnswer(kind, question, key);
}

export const describeItem = ({ unit, topic, kind }: UnitItem) =>
  `${unit ? `Unit ${unit}` : topic}, ${kinds[kind].label}`;

export const formatUnitScore = (score: number) =>
  `${score.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}/10`;

// 95 giây thành 1:35, trên một giờ thành 1:02:05
export function formatDuration(seconds: number) {
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = pad(seconds % 60);
  return hours ? `${hours}:${pad(minutes)}:${rest}` : `${minutes}:${rest}`;
}

export function describeResult(dueAt: string, result: UnitResult | undefined) {
  if (!result) {
    return new Date(dueAt).getTime() < Date.now()
      ? "Quá hạn, chưa làm"
      : "Chưa làm";
  }
  const late = new Date(result.first_at) > new Date(dueAt) ? "Nộp muộn. " : "";
  return `${late}Lần đầu ${formatUnitScore(result.first_score)} trong ${formatDuration(result.first_seconds)}, cao nhất ${formatUnitScore(result.best_score)}, đã làm ${result.attempts} lần`;
}

// Các câu trắc nghiệm từ vựng chưa ghi đủ nghĩa của từng đáp án
export function missingMeanings(
  kind: Kind,
  questions: UnitQuestion[],
  key: UnitKey[],
) {
  if (kind !== "vocab_mcq" && kind !== "synonym") return [];
  return questions
    .filter(
      ({ options }, index) =>
        splitExplain(key[index]?.explain).meanings.length !== options.length,
    )
    .map(({ label }) => label);
}

// Trang danh sách có bài này: đúng Unit và đúng phần, hoặc đúng chuyên đề
export function unitListPath(
  classId: string,
  place: { unit?: number | null; topicId?: string | null; kind: Kind },
  path: "/teacher/units" | "/student/units" = "/teacher/units",
) {
  return `${path}?${new URLSearchParams({
    class: classId,
    ...(place.unit
      ? { unit: String(place.unit), part: kinds[place.kind].part }
      : { topic: place.topicId ?? "" }),
  })}`;
}
