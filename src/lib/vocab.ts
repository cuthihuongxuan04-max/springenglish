import { lookUp } from "@/lib/dictionary";
import { hideWord } from "@/lib/hide-word";

// image: ảnh giáo viên chọn cho cả lớp, là đường dẫn trong kho file bài tập
export type VocabWord = {
  word: string;
  ipa: string;
  meaning: string;
  // Câu ví dụ đầy đủ, lúc hiện trên thẻ mới đục từ đang học
  example?: string;
  image?: string;
};
export type VocabSet = { id: string; title: string; words: VocabWord[] };

// Dòng trong danh sách bộ từ, chưa tải các từ
export type VocabSetSummary = { id: string; title: string; word_count: number };

export const MAX_WORDS = 200;
export const MAX_EXAMPLE = 300;

// Cách viết tắt loại từ dùng chung cho cả web
const KINDS: Record<string, string> = {
  n: "n|noun|danh từ",
  v: "v|verb|động từ",
  adj: "adj|adjective|tính từ",
  adv: "adv|adverb|trạng từ",
  prep: "prep|preposition|giới từ",
  coll: "coll|collocation",
  idm: "idm|idiom|thành ngữ",
  phr: "phr|phrase|cụm từ",
  conj: "conj|conjunction|liên từ",
  pron: "pron|pronoun|đại từ",
  det: "det|determiner|từ hạn định",
};
const shortKind = new Map(
  Object.entries(KINDS).flatMap(([short, names]) =>
    names.split("|").map((name) => [name, short] as const),
  ),
);
const ANY_KIND = `(?:${[...shortKind.keys()].sort((a, b) => b.length - a.length).join("|")})\\.?`;
const KIND_GROUP = `\\(\\s*${ANY_KIND}(?:\\s*[,/]\\s*${ANY_KIND})*\\s*\\)`;

// "(danh từ) căn hộ", "(noun) căn hộ" -> "(n) căn hộ"
export const shortenKinds = (meaning: string) =>
  meaning.replace(
    new RegExp(KIND_GROUP, "gi"),
    (group) =>
      `(${group
        .slice(1, -1)
        .split(/[,/]/)
        .map((name) =>
          shortKind.get(name.trim().replace(/\.$/, "").toLowerCase()),
        )
        .join(", ")})`,
  );

// Tách loại từ đứng cuối: "abandon (v)" -> ["abandon", "(v)"]
const KIND =
  /\s*(\((?:n|v|adj|adv|prep|conj|phr|coll|idm|idiom|pron|det|noun|verb|danh từ|động từ|tính từ|trạng từ|giới từ|liên từ|đại từ|cụm từ|thành ngữ)[^)]*\))\s*$/i;
const IPA = /\s*\/([^/]+)\/\s*/;

const clean = (text: string) => text.replace(/\s+/g, " ").trim();

// Một dòng giáo viên dán: "polite /pəˈlaɪt/ (adj) lịch sự", "polite: lịch sự", "polite - lịch sự",
// hoặc hàng chép từ bảng Word, Excel (các ô cách nhau bằng tab)
export function parseVocabLine(line: string): VocabWord | null {
  const cells = line
    .split("\t")
    .map(clean)
    // Ô đầu của bảng thường là số thứ tự
    .filter((cell, index) => cell && !(index === 0 && /^\d+[.)]?$/.test(cell)))
    // Bảng có cột loại từ: "polite | adj | lịch sự"
    .map((cell, index) => {
      const kind =
        index > 0 && shortKind.get(cell.replace(/\.$/, "").toLowerCase());
      return kind ? `(${kind})` : cell;
    });
  // Ô cuối là câu có chứa từ đang học thì đó là ví dụ: "police | cảnh sát | Call the police!"
  let example = "";
  const last = cells.at(-1) ?? "";
  if (
    /\s/.test(last) &&
    cells
      .slice(1, -1)
      .some((cell) => cell.replace(KIND, "").replace(IPA, "").trim()) &&
    hideWord(last, cells[0].replace(KIND, "")) !== last
  ) {
    example = last;
    cells.pop();
  }
  const text = cells.join("\t").replace(/^(\d+[.)]|[-•*+])\s*/, "");
  if (!text) return null;

  let ipa = "";
  let [word, meaning] = splitWord(text);
  const found = IPA.exec(text);
  if (found) {
    // Phiên âm đứng ngay sau từ hoặc ở cuối dòng. Chỗ khác là dấu gạch của nghĩa: "anh/chị/em"
    const [before, between] = splitWord(text.slice(0, found.index));
    const after = text.slice(found.index + found[0].length);
    // Giữa từ và phiên âm có thể có loại từ: "polite (adj) /pəˈlaɪt/ lịch sự"
    const kindOnly = clean(between).replace(KIND, "") === "";
    if (before && kindOnly) {
      [word, ipa, meaning] = [
        before,
        clean(found[1]),
        `${between} ${after.replace(/^\s*[:=–—-]\s*/, "")}`,
      ];
    } else if (before && !clean(after) && /^\s/.test(found[0])) {
      [word, ipa, meaning] = [before, clean(found[1]), between];
    }
  }

  meaning = clean(meaning.replaceAll("\t", " ")).replace(/^[:=–—-]\s*/, "");
  word = clean(word.replaceAll("\t", " ")).replace(/\s*[:=–—-]$/, "");
  const kind = KIND.exec(word);
  if (kind) {
    word = word.slice(0, kind.index);
    meaning = clean(`${kind[1]} ${meaning}`);
  }
  return word ? { word, ipa, meaning, ...(example && { example }) } : null;
}

function splitWord(text: string): [string, string] {
  const at = /\t|\s*[:=]\s*|\s+[–—-]\s*|\s*[–—]\s*/.exec(text);
  return at
    ? [text.slice(0, at.index), text.slice(at.index + at[0].length)]
    : [text, ""];
}

export const parseVocab = (text: string) =>
  text
    .split("\n")
    .flatMap((line) => parseVocabLine(line.normalize("NFC")) ?? []);

const COLUMNS = {
  word: /^(từ|từ (tiếng anh|vựng|mới)|tiếng anh|(new )?words?|terms?|vocabulary|english)$/i,
  kind: /^(loại từ|từ loại|type|part of speech)$/i,
  ipa: /^(phiên âm|ipa|pronunciation)$/i,
  example: /^(ví dụ|câu ví dụ|examples?|example sentences?|sentences?)$/i,
  meaning:
    /^(nghĩa|nghĩa tiếng việt|tiếng việt|meanings?|definitions?|vietnamese)$/i,
};

// Bảng đọc từ file .xlsx, .csv. Có dòng tên cột như file mẫu thì lấy đúng các cột đó,
// không có thì hiểu từng dòng giống như dán danh sách.
export function parseVocabTable(table: string[][]): VocabWord[] {
  const rows = table.map((row) =>
    row.map((cell) => clean(cell.normalize("NFC"))),
  );
  const find = (row: string[], name: keyof typeof COLUMNS) =>
    row.findIndex((cell) => COLUMNS[name].test(cell));
  const top = rows.findIndex(
    (row) => find(row, "word") >= 0 && find(row, "meaning") >= 0,
  );
  if (top < 0) {
    return rows.flatMap((row) => parseVocabLine(row.join("\t")) ?? []);
  }
  const at = {
    word: find(rows[top], "word"),
    kind: find(rows[top], "kind"),
    ipa: find(rows[top], "ipa"),
    example: find(rows[top], "example"),
    meaning: find(rows[top], "meaning"),
  };
  return rows.slice(top + 1).flatMap((row) => {
    const word = row[at.word] ?? "";
    const meaning = row[at.meaning] ?? "";
    const example = row[at.example] ?? "";
    if (!word) {
      return meaning || example
        ? [{ word, ipa: "", meaning, ...(example && { example }) }]
        : [];
    }
    // Từ là con số thì đừng hiểu nhầm thành số thứ tự
    const parsed = /^\d+$/.test(word)
      ? { word, ipa: "", meaning }
      : parseVocabLine(meaning ? `${word}\t${meaning}` : word);
    if (!parsed) return [];
    const kind = shortKind.get(
      (row[at.kind] ?? "").replace(/^\(|\)$|\.$/g, "").toLowerCase(),
    );
    const ipa = (row[at.ipa] ?? "").replace(/^[/[]|[/\]]$/g, "");
    return [
      {
        ...parsed,
        ipa: ipa || parsed.ipa,
        ...(example && { example }),
        meaning:
          kind && parsed.meaning && !parsed.meaning.startsWith("(")
            ? `(${kind}) ${parsed.meaning}`
            : parsed.meaning,
      },
    ];
  });
}

// Thiếu nghĩa hoặc phiên âm thì lấy từ từ điển của web
export async function fillWord<T extends VocabWord>(item: T): Promise<T> {
  if (item.ipa && item.meaning) return item;
  const entry = await lookUp(item.word).catch(() => null);
  // Từ điển có thể trả về dạng gốc, phiên âm của dạng gốc thì không đúng cho từ này
  if (!entry || entry.word !== item.word.trim().toLowerCase()) return item;
  return {
    ...item,
    ipa: item.ipa || entry.ipa,
    meaning: item.meaning || entry.meanings.join("; ").slice(0, 500),
  };
}

// Điền chỗ thiếu, bỏ từ trùng và báo các từ chưa ổn
export async function completeWords(items: VocabWord[]) {
  const words: VocabWord[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  // Tra cùng lúc, tra lần lượt thì danh sách dài phải chờ rất lâu
  for (const filled of await Promise.all(items.map(fillWord))) {
    const item = { ...filled };
    const key = item.word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    item.meaning = shortenKinds(item.meaning);
    if (!item.meaning) problems.push(`"${item.word}" chưa có nghĩa`);
    else if (item.word.length > 100) {
      problems.push(`"${item.word.slice(0, 30)}..." dài quá`);
    } else if (item.meaning.length > 500 || item.ipa.length > 100) {
      problems.push(`"${item.word}" có nghĩa hoặc phiên âm dài quá`);
    } else if (item.example && item.example.length > MAX_EXAMPLE) {
      problems.push(`Ví dụ của "${item.word}" dài quá`);
    } else words.push(item);
  }
  if (words.length > MAX_WORDS) {
    problems.push(`Một bộ có tối đa ${MAX_WORDS} từ`);
  }
  return { words, problems };
}

// Ưu tiên giọng nằm sẵn trong máy. Giọng tải qua mạng của Chrome phải chờ mới phát.
function pickVoice() {
  const voices = speechSynthesis
    .getVoices()
    .filter(({ lang }) => /^en\b/.test(lang));
  const british = (voice: SpeechSynthesisVoice) =>
    voice.lang.replace("_", "-") === "en-GB";
  return (
    voices.find((voice) => voice.localService && british(voice)) ??
    voices.find((voice) => voice.localService) ??
    voices.find(british) ??
    voices[0]
  );
}

// Giọng đọc có sẵn trong máy của người dùng, không tốn tiền
export function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-GB";
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.rate = 0.9;
  speechSynthesis.speak(utterance);
}

const BADGES = [3, 7, 14, 30, 60, 100];
export const badgesFor = (longest: number) =>
  BADGES.map((days) => ({ days, earned: longest >= days }));

export function shuffle<T>(items: T[]): T[] {
  const mixed = [...items];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

export type QuizQuestion = {
  card: VocabWord;
  // true: hỏi nghĩa của từ. false: hỏi từ của nghĩa
  askWord: boolean;
  options: VocabWord[];
};

// pool: các từ để làm đáp án sai. Từ cùng nghĩa thì bỏ qua để không có hai đáp án đúng.
export function makeQuiz(
  words: VocabWord[],
  pool: VocabWord[],
): QuizQuestion[] {
  return shuffle(words).map((card, index) => {
    const others: VocabWord[] = [];
    for (const item of shuffle(pool)) {
      if (others.length === 3) break;
      if ([card, ...others].every(({ meaning }) => meaning !== item.meaning)) {
        others.push(item);
      }
    }
    return {
      card,
      askWord: index % 2 === 0,
      options: shuffle([card, ...others]),
    };
  });
}

// Không bắt lỗi viết hoa, dấu gạch nối, khoảng trắng thừa
export function sameWord(typed: string, word: string) {
  const plain = (text: string) =>
    text
      .normalize("NFC")
      .toLowerCase()
      .replace(/[‘’]/g, "'")
      .replace(/[-\s]+/g, " ")
      .replace(/[.!?]+$/, "")
      .trim();
  return plain(typed) === plain(word);
}
