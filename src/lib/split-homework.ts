import type { KeyItem } from "@/lib/answer-key";
import { cleanScript } from "@/lib/guide";
import { blocksToText, type DocBlock } from "@/lib/read-docx";
import {
  BLANK,
  buildWorksheet,
  type ExerciseInfo,
  type ExerciseKind,
  type Worksheet,
} from "@/lib/worksheet";

// Giáo viên gửi một file Word có đủ đề, transcript, đáp án của nhiều bài nghe, bài đọc.
// Web tách file theo các dòng tên bài như LISTENING 1, READING 1, TRANSCRIPT, ANSWER KEY.
// Phần của một bài có thể nằm liền nhau, hoặc transcript và đáp án dồn hết xuống cuối file.

export type ExerciseCounts = Record<ExerciseKind, number>;
export type HomeworkFile = {
  worksheet: Worksheet;
  // Transcript của từng bài nghe, trống nếu file không có
  scripts: { title: string; text: string }[];
  // Phần đáp án và giải thích, để AI đọc thêm khi soạn lời giải
  notes: string;
};
export class UnclearFile extends Error {}

const kindWords: Record<ExerciseKind, string> = {
  listening: "listening|nghe|audio|track|recording",
  reading: "reading|đọc(?: hiểu)?|passage",
};
const NUMBER = String.raw`\d{1,2}|[IVX]{1,4}(?![\p{L}])`;
const GENERIC = "exercise|ex|bài tập|bài|part|phần|section|task|passage|text";
// "LISTENING 1", "Part 2: Listening", "BÀI ĐỌC 1 - Climate", "II. READING"
const kindHeading = new RegExp(
  String.raw`^[^\p{L}\p{N}]*(?:(?:(?:${GENERIC})\s*)?(?:${NUMBER}|[A-H])\s*[.:)–-]\s*)?(?:bài\s+|phần\s+)?(${kindWords.listening}|${kindWords.reading})(?![\p{L}])(?:[\s–:-]*(?:(?:comprehension|practice|test|exercise|passage|text|section|part|task|bài|số|no\.?)\s*)*(${NUMBER}))?(?=\s*(?:$|[.:)(–—|-])|\s)`,
  "iu",
);
const genericHeading = new RegExp(
  String.raw`^[^\p{L}\p{N}]*(?:${GENERIC})\.?\s*(${NUMBER})(?![\p{L}\p{N}])`,
  "iu",
);
const scriptWords = String.raw`(?:audio|tape|listening)?\s*(?:transcripts?|scripts?)|lời (?:bài )?nghe|lời thoại|kịch bản`;
const keyWords = String.raw`(?:the |suggested )?answers?(?: keys?)?|keys?|đáp án(?: tham khảo| chi tiết| và giải thích)?`;
// Tên bài đứng trước hoặc sau đều được: "TRANSCRIPT 1", "Listening 1 - Transcript"
const about = String.raw`(?:\s*(?:[–—:.()|-]|of|for|của|bài|exercise|part|section|passage|${kindWords.listening}|${kindWords.reading}|${NUMBER}))*`;
const partOf = (words: string) =>
  new RegExp(
    String.raw`^[^\p{L}\p{N}]*(?:(?:${NUMBER}|[A-H])\s*[.)]\s*)?${about}\s*(?:${words})(?![\p{L}])(?:\s*$|\s*[:–—(|.-]|\s+(?=\d|of |for |của |bài |${kindWords.listening}|${kindWords.reading}))`,
    "iu",
  );
const scriptHeading = partOf(scriptWords);
const keyHeading = partOf(keyWords);
const anyKind = new RegExp(
  String.raw`(${kindWords.listening}|${kindWords.reading})(?![\p{L}])`,
  "iu",
);
const anyNumber = new RegExp(String.raw`(?<![\p{L}\p{N}])(${NUMBER})`, "iu");
const MAX_HEADING = 120;

const kindOf = (word: string): ExerciseKind =>
  new RegExp(`^(?:${kindWords.listening})$`, "iu").test(word)
    ? "listening"
    : "reading";
const roman = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
const toNumber = (text?: string) => {
  if (!text) return undefined;
  const at = roman.indexOf(text.toLowerCase());
  return at >= 0 ? at + 1 : Number(text) || undefined;
};

type Heading = {
  type: "exercise" | "script" | "key";
  kind?: ExerciseKind;
  number?: number;
  // Dòng này chỉ có tên bài, không có gì khác để học sinh đọc
  bare: boolean;
};

const plainText = (block: string) => block.replace(/<[^<>\n]*>/g, "").trim();

function headingOf(block: DocBlock): Heading | undefined {
  if (typeof block !== "string") return;
  const line = plainText(block).split("\n")[0].trim();
  if (!line || line.length > MAX_HEADING || new RegExp(BLANK).test(line))
    return;
  for (const [type, pattern] of [
    ["script", scriptHeading],
    ["key", keyHeading],
  ] as const) {
    if (!pattern.test(line)) continue;
    const word = line
      .replace(new RegExp(type === "script" ? scriptWords : keyWords, "iu"), "")
      .match(anyKind)?.[1];
    return {
      type,
      kind: word ? kindOf(word) : undefined,
      number: toNumber(line.match(anyNumber)?.[1]),
      bare: true,
    };
  }
  const match = line.match(kindHeading);
  if (!match) return;
  const number = toNumber(match[2]);
  const rest = line.slice(match[0].length);
  // "Reading is fun", "Nghe và điền từ" là câu bình thường
  if (!number && /^\s*[^\s.:)(–—|-]/u.test(rest)) return;
  // "Audio", "Passage" không có số thì chưa chắc là tên bài
  if (!number && /^(?:audio|track|recording|passage)$/iu.test(match[1])) return;
  return {
    type: "exercise",
    kind: kindOf(match[1]),
    number,
    bare: !/[\p{L}\p{N}]/u.test(rest) && !block.includes("\n"),
  };
}

const numberOf = (block: DocBlock) =>
  typeof block === "string" && plainText(block).length <= MAX_HEADING
    ? toNumber(plainText(block).match(genericHeading)?.[1])
    : undefined;

type Zone = "sheet" | "script" | "key";
type Part = { kind: ExerciseKind; title: string };
type Segment = { zone: Zone; part: number | null; blocks: DocBlock[] };

// Transcript còn chỗ trống là bài điền từ cho học sinh, không phải lời giải
const isGapFill = ({ blocks }: Segment) =>
  new RegExp(BLANK).test(blocksToText(blocks));

const kindNames = { listening: "Bài nghe", reading: "Bài đọc" };

function splitFile(source: DocBlock[], counts: ExerciseCounts) {
  const total = counts.listening + counts.reading;
  // Tên bài hay được đặt trong khung, Word lưu khung thành bảng một ô
  const blocks = source.flatMap((block) => {
    if (typeof block === "string" || block.length !== 1) return [block];
    if (block[0].length !== 1) return [block];
    const lines = block[0][0].split("\n");
    return lines.some((line) => headingOf(line)) ? lines : [block];
  });
  const headings = blocks.map(headingOf);

  // Mỗi loại bài được nhận ra bằng số ghi sau LISTENING, READING. File không ghi thì dùng
  // "Bài 1", "Part 1" nằm dưới dòng LISTENING, READING.
  const kinds = (["listening", "reading"] as const).filter(
    (kind) => counts[kind] > 0,
  );
  const numbers = {} as Record<ExerciseKind, number[]>;
  const usesGeneric = {} as Record<ExerciseKind, boolean>;
  for (const kind of kinds) {
    const own = headings.filter(
      (heading) => heading?.type === "exercise" && heading.kind === kind,
    );
    const numbered = [
      ...new Set(own.flatMap((heading) => heading?.number ?? [])),
    ];
    usesGeneric[kind] = false;
    numbers[kind] = numbered;
    if (numbered.length === counts[kind]) continue;
    if (counts[kind] === 1 && (own.length > 0 || total === 1)) {
      numbers[kind] = [];
      continue;
    }
    let group: ExerciseKind | undefined =
      kinds.length === 1 ? kinds[0] : undefined;
    const generic = new Set<number>();
    blocks.forEach((block, index) => {
      const heading = headings[index];
      if (heading?.type === "exercise") group = heading.kind;
      const number = heading ? undefined : numberOf(block);
      if (group === kind && number) generic.add(number);
    });
    if (numbered.length === 0 && generic.size === counts[kind]) {
      usesGeneric[kind] = true;
      numbers[kind] = [...generic];
      continue;
    }
    const seen = Math.max(numbered.length, own.length > 0 ? 1 : 0);
    const name = kind === "listening" ? "LISTENING" : "READING";
    const wanted = Array.from({ length: counts[kind] }, (_, i) =>
      counts[kind] === 1 ? name : `${name} ${i + 1}`,
    ).join(", ");
    throw new UnclearFile(
      `Web thấy ${seen} ${kindNames[kind].toLowerCase()} trong file, không phải ${counts[kind]}. Trong file Word, bạn ghi ${wanted} ở một dòng riêng trên đầu mỗi bài rồi chọn lại file.`,
    );
  }

  const parts: Part[] = [];
  const places = new Map<string, number>();
  const segments: Segment[] = [];
  let zone: Zone = "sheet";
  let current: number | null = null;
  let group: ExerciseKind | undefined =
    kinds.length === 1 ? kinds[0] : undefined;
  const open = () => segments.push({ zone, part: current, blocks: [] });
  const has = (part: number, kind: Zone) =>
    segments.some(
      (item) =>
        item.part === part &&
        item.zone === kind &&
        item.blocks.length > 0 &&
        !(kind === "script" && isGapFill(item)),
    );
  // Chỉ có một bài của loại này thì có số hay không cũng là bài đó
  const placeOf = (kind: ExerciseKind, number?: number) =>
    places.get(
      counts[kind] === 1
        ? kind
        : `${kind} ${numbers[kind].includes(number ?? 0) ? number : ""}`,
    );
  const listening = () =>
    parts.flatMap((part, index) => (part.kind === "listening" ? [index] : []));
  function enter(kind: ExerciseKind, number?: number) {
    const place = placeOf(kind, number);
    if (place !== undefined) {
      if (place === current) return false;
      current = place;
    } else {
      const order = parts.filter((part) => part.kind === kind).length + 1;
      places.set(counts[kind] === 1 ? kind : `${kind} ${number}`, parts.length);
      parts.push({
        kind,
        title:
          counts[kind] === 1 ? kindNames[kind] : `${kindNames[kind]} ${order}`,
      });
      current = parts.length - 1;
      zone = "sheet";
    }
    open();
    return true;
  }

  // Một bài duy nhất thì không cần tên bài
  if (total === 1) enter(kinds[0]);
  else open();

  blocks.forEach((block, index) => {
    const heading = headings[index];
    const add = () => segments.at(-1)!.blocks.push(block);
    if (heading?.type === "script" && counts.listening > 0) {
      const order = listening();
      zone = "script";
      group = "listening";
      const named =
        placeOf("listening", heading.number) ??
        (heading.number ? order[heading.number - 1] : undefined);
      current =
        named ??
        (current !== null &&
        parts[current].kind === "listening" &&
        !has(current, "script")
          ? current
          : (order.find((part) => !has(part, "script")) ?? null));
      open();
      const rest = (block as string).split("\n").slice(1).join("\n");
      if (rest.trim()) segments.at(-1)!.blocks.push(rest);
      return;
    }
    if (heading?.type === "key") {
      zone = "key";
      const named = heading.kind && placeOf(heading.kind, heading.number);
      if (named !== undefined) current = named;
      else if (
        total > 1 &&
        parts.length === total &&
        !parts.some((_, part) => has(part, "key"))
      ) {
        // Đáp án của tất cả các bài dồn một chỗ
        current = null;
      }
      open();
      return;
    }
    if (heading?.type === "exercise" && heading.kind && total > 1) {
      const { kind, number, bare } = heading;
      group = kind;
      if (counts[kind] > 0) {
        if (
          counts[kind] === 1 ||
          (!usesGeneric[kind] && number && numbers[kind].includes(number))
        ) {
          const wasInSheet = zone === "sheet";
          const moved = enter(kind, number);
          if (zone === "sheet" && !(bare && (moved || !wasInSheet))) add();
          return;
        }
        // Dòng LISTENING chung cho nhiều bài, bài đầu tiên nằm ở dưới
        const known = parts.filter((part) => part.kind === kind).length;
        if (known < counts[kind]) {
          zone = "sheet";
          current = null;
          open();
          if (!bare) add();
          return;
        }
        if (zone !== "sheet") return;
      }
    } else if (!heading && total > 1) {
      const number = numberOf(block);
      if (number && group && usesGeneric[group]) {
        if (numbers[group].includes(number)) {
          enter(group, number);
          if (zone !== "script") add();
          return;
        }
      } else if (number && zone === "script") {
        // Trong phần transcript chung: "Part 1", "Bài 2"
        const place = listening()[number - 1];
        if (place !== undefined && place !== current) {
          current = place;
          open();
          return;
        }
      }
    }
    add();
  });

  for (const segment of segments) {
    if (segment.zone === "script" && isGapFill(segment)) segment.zone = "sheet";
  }
  const collect = (part: number | null, wanted: Zone) =>
    segments
      .filter((item) => item.part === part && item.zone === wanted)
      .flatMap((item) => item.blocks);
  // Lời dẫn nằm trước tên bài thì đi với bài ngay sau nó
  segments.forEach((segment, index) => {
    if (segment.zone !== "sheet" || segment.part !== null) return;
    segment.part =
      segments.slice(index).find((item) => item.part !== null)?.part ?? 0;
  });
  return {
    parts: parts.map((part, index) => ({
      ...part,
      blocks: collect(index, "sheet"),
      script: collect(index, "script"),
      key: collect(index, "key"),
    })),
    sharedKey: collect(null, "key"),
  };
}

// Bảng hai cột "người nói | lời nói" thì mỗi hàng là một dòng
const scriptText = (blocks: DocBlock[]) =>
  cleanScript(
    blocks
      .map((block) =>
        typeof block === "string"
          ? block
          : block
              .map((row) => row.map((cell) => cell.trim()).join(" "))
              .join("\n"),
      )
      .join("\n"),
  );

export function readHomeworkFile(
  file: DocBlock[],
  counts: ExerciseCounts,
  // File đáp án riêng, nếu trong file chính chưa có
  keyFile?: DocBlock[],
): HomeworkFile {
  const { parts, sharedKey } = splitFile(
    keyFile ? [...file, "ANSWER KEY", ...keyFile] : file,
    counts,
  );
  const sheets = parts.map(({ blocks, key }) =>
    buildWorksheet(blocks, key.length > 0 ? key : undefined),
  );
  parts.forEach(({ title }, index) => {
    if (sheets[index].key.length === 0) {
      throw new UnclearFile(
        `Web không tìm thấy câu nào của ${title.toLowerCase()}. Đề cần có số câu, và chỗ trống ____ hoặc đáp án A, B, C, D.`,
      );
    }
  });
  const answers = sheets.map((sheet) => sheet.key);
  if (sharedKey.some((block) => blocksToText([block]))) {
    // Đáp án chung cho các bài: dò trên cả đề, vì số câu có thể bắt đầu lại ở mỗi bài
    const whole = buildWorksheet(
      parts.flatMap((part) => part.blocks),
      sharedKey,
    );
    const labels = (items: KeyItem[]) => items.map(({ label }) => label).join();
    if (labels(whole.key) === labels(answers.flat())) {
      let at = 0;
      for (const items of answers) {
        for (const item of items) {
          const { accepted } = whole.key[at++];
          if (item.accepted.length === 0) item.accepted = accepted;
        }
      }
    }
  }

  const several = parts.length > 1;
  const exercises = parts.map(({ kind, title }, index): ExerciseInfo => ({
    kind,
    title,
    blocks: sheets[index].sheet.blocks.length,
    questions: answers[index].length,
  }));
  return {
    worksheet: {
      sheet: {
        blocks: sheets.flatMap((item) => item.sheet.blocks),
        inputs: sheets.flatMap((item) => item.sheet.inputs),
        ...(several && { exercises }),
      },
      key: answers.flatMap((items, index) =>
        several
          ? items.map((item) => ({
              ...item,
              section: [parts[index].title, item.section]
                .filter(Boolean)
                .join(", ")
                .slice(0, 200),
            }))
          : items,
      ),
      hasPictures: sheets.some((item) => item.hasPictures),
    },
    scripts: parts
      .filter((part) => part.kind === "listening")
      .map(({ title, script }) => ({ title, text: scriptText(script) })),
    notes: blocksToText([...parts.flatMap((part) => part.key), ...sharedKey]),
  };
}
