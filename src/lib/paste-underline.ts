const BLOCKS = new Set(["P", "DIV", "LI", "TR", "H1", "H2", "H3", "H4"]);

function isUnderlined(element: Element) {
  if (element.tagName === "A") return false;
  return (
    element.tagName === "U" ||
    /text-decoration[^;]*underline/i.test(element.getAttribute("style") ?? "")
  );
}

// Dán từ Word hoặc Google Docs: chữ gạch chân thành [chữ]. Không có chữ gạch chân
// thì trả về null để trình duyệt dán như bình thường.
export function underlinedPaste(html: string) {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  let found = false;

  function read(node: Node, underlined: boolean): string {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(/\s+/gu, " ");
      // Gạch chân chỗ trống hoặc chữ cái A. B. C. D. thì không phải phần cần đọc
      if (
        !underlined ||
        !/[\p{L}\d]/u.test(text) ||
        /^\s*[A-D]\s*[.)]\s*$/u.test(text)
      ) {
        return text;
      }
      found = true;
      return text.replace(/^(\s*(?:[A-D]\s*[.)]\s*)?)(.*?)(\s*)$/u, "$1[$2]$3");
    }
    if (!(node instanceof Element)) return "";
    if (node.tagName === "STYLE" || node.tagName === "SCRIPT") return "";
    if (node.tagName === "BR") return "\n";
    const inner = [...node.childNodes]
      .map((child) => read(child, underlined || isUnderlined(node)))
      .join("");
    if (node.tagName === "TD") return `${inner.trim()}\t`;
    if (node.tagName === "LI" && node.parentElement?.tagName === "OL") {
      const order = [...node.parentElement.children].indexOf(node) + 1;
      return `\n${node.parentElement.getAttribute("type") === "A" ? `${"ABCD"[order - 1]}` : order}. ${inner.trim()}\n`;
    }
    return BLOCKS.has(node.tagName) ? `\n${inner.trim()}\n` : inner;
  }

  const text = read(body, false)
    .replaceAll("][", "")
    .replace(/[^\S\n]*\n\s*/gu, "\n")
    .trim();
  return found ? text : null;
}
