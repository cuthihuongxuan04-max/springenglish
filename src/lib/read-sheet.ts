import { unzip } from "@/lib/unzip";

// Đọc file .xlsx, .csv hoặc nội dung dán từ Google Sheets thành bảng chữ

const sheetFiles =
  /^xl\/(sharedStrings|workbook|worksheets\/[^/]+|_rels\/workbook\.xml)\.(xml|rels)$/;

function columnIndex(reference: string) {
  let index = 0;
  for (const letter of reference.replace(/\d+/g, "")) {
    index = index * 26 + letter.charCodeAt(0) - 64;
  }
  return index - 1;
}

function firstSheetName(files: Map<string, string>) {
  const parse = (name: string) =>
    new DOMParser().parseFromString(files.get(name) ?? "", "text/xml");
  const id = parse("xl/workbook.xml")
    .getElementsByTagName("sheet")[0]
    ?.getAttribute("r:id");
  const target = [
    ...parse("xl/_rels/workbook.xml.rels").getElementsByTagName("Relationship"),
  ]
    .find((item) => item.getAttribute("Id") === id)
    ?.getAttribute("Target");
  return target?.startsWith("/") ? target.slice(1) : `xl/${target}`;
}

async function readXlsx(file: File): Promise<string[][]> {
  const files = await unzip(await file.arrayBuffer(), sheetFiles);
  const sheet = files.get(firstSheetName(files));
  if (!sheet) throw new Error("no sheet");
  const parser = new DOMParser();
  const textOf = (element: Element) =>
    [...element.getElementsByTagName("t")]
      // Chữ phiên âm đi kèm (rPh) không phải nội dung ô
      .filter((item) => item.parentElement?.tagName !== "rPh")
      .map((item) => item.textContent)
      .join("");
  const shared = [
    ...parser
      .parseFromString(files.get("xl/sharedStrings.xml") ?? "<sst/>", "text/xml")
      .getElementsByTagName("si"),
  ].map(textOf);

  return [
    ...parser.parseFromString(sheet, "text/xml").getElementsByTagName("row"),
  ].map((row) => {
    const cells: string[] = [];
    for (const cell of row.getElementsByTagName("c")) {
      const type = cell.getAttribute("t");
      const value = cell.getElementsByTagName("v")[0]?.textContent ?? "";
      const text =
        type === "s"
          ? shared[Number(value)]
          : type === "inlineStr"
            ? textOf(cell)
            : // Số dài có thể được ghi dạng 9.12E8
              /^-?[\d.]+E\+?\d+$/i.test(value)
              ? String(Number(value))
              : value;
      cells[columnIndex(cell.getAttribute("r") ?? "A")] = text ?? "";
    }
    return Array.from(cells, (cell) => (cell ?? "").trim());
  });
}

export function readTable(text: string): string[][] {
  const content = text.replace(/^\uFEFF/, "");
  const firstLine = content.split("\n", 1)[0];
  const separator = ["\t", ";", ","].find((item) => firstLine.includes(item)) ?? "\t";
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (quoted) {
      if (char === '"' && content[i + 1] === '"') cell += content[++i];
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === separator || char === "\n") {
      rows[rows.length - 1].push(cell.trim());
      cell = "";
      if (char === "\n") rows.push([]);
    } else cell += char;
  }
  rows[rows.length - 1].push(cell.trim());
  return rows.filter((row) => row.some(Boolean));
}

export async function readSheet(file: File): Promise<string[][]> {
  return /\.xlsx$/i.test(file.name)
    ? readXlsx(file)
    : readTable(await file.text());
}
