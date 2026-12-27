// Tạo file Excel ngay trên máy người dùng, không cần máy chủ
export type Cell = string | number | null | undefined;
// Dòng đầu là tên các cột
export type ExcelSheet = { name: string; rows: Cell[][] };

// Excel không nhận ô dài hơn mức này
const MAX_CELL = 32_767;
const MAX_WIDTH = 60;

const escapeXml = (text: string) =>
  text
    // Ký tự điều khiển làm Excel báo file hỏng
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function columnName(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : columnName(Math.floor(index / 26) - 1) + letter;
}

function cellXml(cell: Cell, column: number, row: number) {
  if (cell === null || cell === undefined || cell === "") return "";
  const at = `r="${columnName(column)}${row}"${row === 1 ? ' s="1"' : ""}`;
  return typeof cell === "number" && Number.isFinite(cell)
    ? `<c ${at}><v>${cell}</v></c>`
    : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(cell).slice(0, MAX_CELL))}</t></is></c>`;
}

const widthOf = (cell: Cell) =>
  Math.max(
    ...String(cell ?? "")
      .split("\n", 20)
      .map((line) => line.length),
  );

function sheetXml(rows: Cell[][]) {
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const widths = Array.from({ length: columns }, (_, column) => {
    let width = 8;
    for (const row of rows) width = Math.max(width, widthOf(row[column]) + 2);
    return Math.min(MAX_WIDTH, width);
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths
    .map(
      (width, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
    )
    .join("")}</cols><sheetData>${rows
    .map(
      (row, index) =>
        `<row r="${index + 1}">${row.map((cell, column) => cellXml(cell, column, index + 1)).join("")}</row>`,
    )
    .join("")}</sheetData></worksheet>`;
}

// Tên trang tính tối đa 31 ký tự, không trùng nhau, không có các dấu Excel cấm
function sheetNames(sheets: ExcelSheet[]) {
  const used = new Set<string>();
  return sheets.map(({ name }, index) => {
    const clean =
      name
        .replace(/[[\]:*?/\\']/g, " ")
        .replace(/\s+/g, " ")
        .trim() || `Trang ${index + 1}`;
    let result = clean.slice(0, 31).trim();
    for (let n = 2; used.has(result.toLowerCase()); n++) {
      result = `${clean.slice(0, 31 - String(n).length - 1).trim()} ${n}`;
    }
    used.add(result.toLowerCase());
    return result;
  });
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(data: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([data])
    .stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// File .xlsx là file nén zip chứa các file XML
async function zip(files: [string, string][]) {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const packed = await deflate(data);
    // Phần giống nhau của đầu file và của mục lục
    const info = new DataView(new ArrayBuffer(26));
    info.setUint16(0, 20, true);
    info.setUint16(2, 0x0800, true); // tên file là UTF-8
    info.setUint16(4, 8, true); // nén deflate
    info.setUint16(8, 0x21, true); // ngày 1/1/1980
    info.setUint32(10, crc32(data), true);
    info.setUint32(14, packed.length, true);
    info.setUint32(18, data.length, true);
    info.setUint16(22, name.length, true);
    const shared = new Uint8Array(info.buffer);

    const local = new Uint8Array(30 + name.length);
    local.set([0x50, 0x4b, 3, 4]);
    local.set(shared, 4);
    local.set(name, 30);

    const entry = new Uint8Array(46 + name.length);
    entry.set([0x50, 0x4b, 1, 2, 20, 0]);
    entry.set(shared, 6);
    new DataView(entry.buffer).setUint32(42, offset, true);
    entry.set(name, 46);

    parts.push(local, packed);
    index.push(entry);
    offset += local.length + packed.length;
  }
  const indexSize = index.reduce((total, { length }) => total + length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, indexSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...index, end], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function buildExcel(sheets: ExcelSheet[]): Promise<Blob> {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pack = "http://schemas.openxmlformats.org/package/2006";
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const names = sheetNames(sheets);
  return zip([
    [
      "[Content_Types].xml",
      `${head}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join("")}</Types>`,
    ],
    [
      "_rels/.rels",
      `${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${head}<Relationships xmlns="${pack}/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${names.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      // Kiểu 0 là chữ thường, kiểu 1 là chữ đậm của dòng tên cột
      "xl/styles.xml",
      `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    ],
    ...sheets.map(({ rows }, i): [string, string] => [
      `xl/worksheets/sheet${i + 1}.xml`,
      sheetXml(rows),
    ]),
  ]);
}

export async function downloadExcel(fileName: string, sheets: ExcelSheet[]) {
  const url = URL.createObjectURL(await buildExcel(sheets));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName.replace(/[\\/:*?"<>|]/g, " ").trim()}.xlsx`;
  link.click();
  // Safari cần thêm chút thời gian để lưu file
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
