import { unzip } from "@/lib/unzip";

// Đọc file .docx thành chữ để AI chấm. Giữ lại số thứ tự tự động và các dấu học sinh,
// giáo viên hay dùng để chọn đáp án: <b> đậm, <u> gạch chân, <s> gạch ngang,
// <hl> tô nền, <c> đổi màu chữ.

type Marks = {
  b: boolean;
  u: boolean;
  s: boolean;
  hl: string;
  c: string;
};
type Paragraph = {
  parts: { text: string; marks: Marks }[];
  list?: { id: string; level: number };
};
type Level = { start: number; format: string; text: string };

// Một đoạn văn, hoặc một bảng gồm các hàng, mỗi hàng là danh sách ô
export type DocBlock = string | string[][];

const noMarks: Marks = { b: false, u: false, s: false, hl: "", c: "" };

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
const decode = (text: string) =>
  text.replace(/&(#x?)?(\w+);/gi, (whole, code, name) =>
    code
      ? String.fromCodePoint(parseInt(name, code.length > 1 ? 16 : 10) || 32)
      : (entities[name] ?? whole),
  );

const attribute = (attributes: string, name: string) =>
  attributes.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
const value = (attributes: string) => attribute(attributes, "w:val");
const isOn = (attributes: string) =>
  !["0", "false", "off", "none"].includes(value(attributes) ?? "");
const colorOf = (color = "") =>
  /^(auto|none|0{6}|f{6})?$/i.test(color) ? "" : color;

function toRoman(number: number) {
  const steps: [number, string][] = [
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let rest = number;
  let result = "";
  for (const [size, letters] of steps) {
    while (rest >= size) {
      result += letters;
      rest -= size;
    }
  }
  return result;
}

function formatNumber(number: number, format: string) {
  const letters = String.fromCharCode(97 + ((number - 1) % 26)).repeat(
    Math.ceil(number / 26),
  );
  switch (format) {
    case "upperLetter":
      return letters.toUpperCase();
    case "lowerLetter":
      return letters;
    case "upperRoman":
      return toRoman(number).toUpperCase();
    case "lowerRoman":
      return toRoman(number);
    default:
      return String(number);
  }
}

// Word không ghi sẵn "1.", "A." của danh sách tự động nên phải tự đếm lại
function createNumbering(xml = "") {
  const lists = new Map<string, Map<number, Level>>();
  for (const [, attributes, body] of xml.matchAll(
    /<w:abstractNum\s([^>]*)>([\s\S]*?)<\/w:abstractNum>/g,
  )) {
    const levels = new Map<number, Level>();
    for (const [, levelAttributes, level] of body.matchAll(
      /<w:lvl\s([^>]*)>([\s\S]*?)<\/w:lvl>/g,
    )) {
      const read = (name: string) =>
        value(level.match(new RegExp(`<${name}\\s([^>]*)>`))?.[1] ?? "");
      levels.set(Number(attribute(levelAttributes, "w:ilvl")), {
        start: Number(read("w:start") ?? 1),
        format: read("w:numFmt") ?? "decimal",
        text: decode(read("w:lvlText") ?? ""),
      });
    }
    lists.set(attribute(attributes, "w:abstractNumId") ?? "", levels);
  }

  const uses = new Map<
    string,
    { list: string; restarts: Map<number, number> }
  >();
  for (const [, attributes, body] of xml.matchAll(
    /<w:num\s([^>]*)>([\s\S]*?)<\/w:num>/g,
  )) {
    const restarts = new Map(
      [
        ...body.matchAll(
          /<w:lvlOverride\s([^>]*)>\s*<w:startOverride\s([^>]*)>/g,
        ),
      ].map(([, level, start]) => [
        Number(attribute(level, "w:ilvl")),
        Number(value(start)),
      ]),
    );
    uses.set(attribute(attributes, "w:numId") ?? "", {
      list: value(body.match(/<w:abstractNumId\s([^>]*)>/)?.[1] ?? "") ?? "",
      restarts,
    });
  }

  const counters = new Map<string, number[]>();
  const started = new Set<string>();
  return ({ id, level }: { id: string; level: number }) => {
    const use = uses.get(id);
    const levels = use && lists.get(use.list);
    const own = levels?.get(level);
    if (!use || !levels || !own) return "";
    if (own.format === "bullet") return "• ";
    if (own.format === "none") return "";

    const counts = counters.get(use.list) ?? [];
    counters.set(use.list, counts);
    const restart = use.restarts.get(level);
    if (restart !== undefined && !started.has(`${id}-${level}`)) {
      counts[level] = restart;
    } else {
      counts[level] =
        counts[level] === undefined ? own.start : counts[level] + 1;
    }
    started.add(`${id}-${level}`);
    counts.length = level + 1;
    const label = own.text.replace(/%(\d)/g, (_, place) => {
      const target = levels.get(place - 1);
      return formatNumber(
        counts[place - 1] ?? target?.start ?? 1,
        target?.format ?? "decimal",
      );
    });
    return label ? `${label} ` : "";
  };
}

function wrap(text: string, marks: Marks) {
  // Không bọc khoảng trắng, trừ khi được gạch chân hay tô nền
  if (!text.trim() && !marks.u && !marks.hl) return text;
  let result = text;
  if (marks.b) result = `<b>${result}</b>`;
  if (marks.u) result = `<u>${result}</u>`;
  if (marks.s) result = `<s>${result}</s>`;
  if (marks.c) result = `<c ${marks.c}>${result}</c>`;
  if (marks.hl) result = `<hl ${marks.hl}>${result}</hl>`;
  return result;
}

function toText({ parts }: Paragraph) {
  let text = "";
  for (let i = 0; i < parts.length; i++) {
    const { marks } = parts[i];
    let run = parts[i].text;
    // Word hay cắt một từ thành nhiều đoạn cùng kiểu chữ
    while (
      parts[i + 1] &&
      JSON.stringify(parts[i + 1].marks) === JSON.stringify(marks)
    ) {
      run += parts[++i].text;
    }
    text += wrap(run, marks);
  }
  return text;
}

const rowText = (cells: string[]) => `| ${cells.join(" | ")} |`;
const blockText = (block: DocBlock) =>
  typeof block === "string" ? block : block.map(rowText).join("\n");

function convert(
  xml: string,
  numbering: ReturnType<typeof createNumbering>,
): DocBlock[] {
  // Ô bảng và khung chữ nằm lồng trong đoạn văn nên cần xếp chồng
  const blocks: DocBlock[][] = [[]];
  // Bảng đang đọc ở từng lớp lồng nhau
  const tables: string[][][] = [];
  const rows: string[][] = [];
  const paragraphs: Paragraph[] = [];
  let marks = noMarks;
  // Tên thẻ đang bỏ qua: bản dự phòng cho Word cũ và chữ đã xóa khi theo dõi sửa đổi
  let skipping = "";
  let skipDepth = 0;
  let inText = false;
  let inParagraphStyle = false;
  let inRunStyle = false;

  const add = (text: string) => paragraphs.at(-1)?.parts.push({ text, marks });

  for (const [, slash, name, attributes, self, text] of xml.matchAll(
    /<(\/?)([\w:]+)((?:\s[^>]*?)?)(\/?)>|([^<]+)/g,
  )) {
    if (skipping) {
      if (name === skipping && !self) skipDepth += slash ? -1 : 1;
      if (skipDepth === 0) skipping = "";
      continue;
    }
    if (text !== undefined) {
      if (inText) add(decode(text));
      continue;
    }
    if (slash) {
      switch (name) {
        case "w:t":
        case "m:t":
          inText = false;
          break;
        case "w:pPr":
          inParagraphStyle = false;
          break;
        case "w:rPr":
          inRunStyle = false;
          break;
        case "w:r":
          marks = noMarks;
          break;
        case "w:p": {
          const paragraph = paragraphs.pop();
          if (paragraph) {
            const label = paragraph.list ? numbering(paragraph.list) : "";
            blocks.at(-1)!.push(label + toText(paragraph));
          }
          break;
        }
        case "w:tc":
          if (blocks.length > 1) {
            rows.at(-1)?.push(blocks.pop()!.map(blockText).join("\n").trim());
          }
          break;
        case "w:tr": {
          const cells = rows.pop();
          if (cells) tables.at(-1)?.push(cells);
          break;
        }
        case "w:tbl": {
          const table = tables.pop();
          if (table) blocks.at(-1)!.push(table);
          break;
        }
      }
      continue;
    }

    if (name === "mc:Fallback" || name === "w:del" || name === "w:moveFrom") {
      if (!self) {
        skipping = name;
        skipDepth = 1;
      }
    } else if (inParagraphStyle) {
      // Kiểu chữ của dấu xuống dòng nằm ở đây, không phải của chữ trong đoạn
      const paragraph = paragraphs.at(-1);
      if (name === "w:numId" && paragraph) {
        const id = value(attributes) ?? "0";
        paragraph.list =
          id === "0" ? undefined : { level: paragraph.list?.level ?? 0, id };
      } else if (name === "w:ilvl" && paragraph) {
        paragraph.list = { id: "", level: Number(value(attributes)) };
      }
    } else if (inRunStyle) {
      if (name === "w:b") marks = { ...marks, b: isOn(attributes) };
      else if (name === "w:u") marks = { ...marks, u: isOn(attributes) };
      else if (name === "w:strike" || name === "w:dstrike") {
        marks = { ...marks, s: isOn(attributes) };
      } else if (name === "w:color") {
        marks = { ...marks, c: colorOf(value(attributes)) };
      } else if (name === "w:highlight") {
        marks = { ...marks, hl: colorOf(value(attributes)) };
      } else if (name === "w:shd" && !marks.hl) {
        marks = { ...marks, hl: colorOf(attribute(attributes, "w:fill")) };
      }
    } else if (self) {
      if (name === "w:p") blocks.at(-1)!.push("");
      else if (name === "w:tab") add("\t");
      else if (name === "w:br" || name === "w:cr") add("\n");
      else if (name === "w:noBreakHyphen") add("-");
      else if (name === "w:sym") add("•");
      else if (name === "v:imagedata") add("[hình]");
    } else {
      switch (name) {
        case "w:t":
        case "m:t":
          inText = true;
          break;
        case "w:pPr":
          inParagraphStyle = true;
          break;
        case "w:rPr":
          inRunStyle = true;
          break;
        case "w:p":
          paragraphs.push({ parts: [] });
          break;
        case "w:tbl":
          tables.push([]);
          break;
        case "w:tr":
          rows.push([]);
          break;
        case "w:tc":
          blocks.push([]);
          break;
        case "pic:pic":
        case "v:imagedata":
          add("[hình]");
          break;
      }
    }
  }
  return blocks[0];
}

export async function readDocxBlocks(buffer: ArrayBuffer): Promise<DocBlock[]> {
  const files = await unzip(buffer, /^word\/(document|numbering)\.xml$/);
  const xml = files.get("word/document.xml");
  if (!xml) throw new Error("not a docx");
  return convert(xml, createNumbering(files.get("word/numbering.xml")));
}

export function blocksToText(blocks: DocBlock[]) {
  return blocks
    .map(blockText)
    .join("\n")
    .replace(/[^\S\n]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function readDocx(buffer: ArrayBuffer): Promise<string> {
  return blocksToText(await readDocxBlocks(buffer));
}
