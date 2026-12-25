// File Word nhỏ có thể được nén từ nội dung khổng lồ để làm treo máy chủ
const MAX_TEXT_BYTES = 30 * 1024 * 1024;

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const reader = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_TEXT_BYTES) {
      await reader.cancel();
      throw new Error("file too big");
    }
    text += decoder.decode(value, { stream: true });
  }
}

// File .xlsx và .docx là file nén zip chứa các file XML. Chỉ giải nén file có tên khớp.
export async function unzip(
  buffer: ArrayBuffer,
  wanted: RegExp,
): Promise<Map<string, string>> {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");

  const files = new Map<string, string>();
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const skip = view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(
      new Uint8Array(buffer, at + 46, nameLength),
    );
    if (wanted.test(name)) {
      const start =
        local +
        30 +
        view.getUint16(local + 26, true) +
        view.getUint16(local + 28, true);
      const data = new Uint8Array(buffer, start, size);
      files.set(
        name,
        method === 0 ? new TextDecoder().decode(data) : await inflate(data),
      );
    }
    at += 46 + nameLength + skip;
  }
  return files;
}
