// Bộ đọc cần chữ đậm trên nền sáng, nên phụ đề trắng hoặc vàng được lọc riêng ra trước.
// bright chỉ lấy màu trắng tinh, dùng khi cảnh cũng có áo hoặc tường trắng.
export type Look = "plain" | "white" | "bright" | "yellow";
export const looks: Look[] = ["white", "bright", "plain", "yellow"];

function shade(look: Look, red: number, green: number, blue: number) {
  if (look === "plain") return 0.3 * red + 0.59 * green + 0.11 * blue;
  const low = Math.min(red, green, blue);
  const ink = {
    white: (low - 115) * 1.8,
    bright: (low - 190) * 4,
    yellow: (Math.min(red, green) - 0.6 * blue - 100) * 2.5,
  }[look];
  return 255 - Math.max(0, Math.min(255, ink));
}

// Ảnh màu thành ảnh xám: 0 là nét chữ, 255 là nền
export function toInk(data: ArrayLike<number>, look: Look) {
  const gray = new Uint8Array(data.length / 4);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = shade(look, data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  return gray;
}

// Xóa các mảng liền nhau cao hơn một chữ cái: áo trắng, bầu trời, cửa sổ
export function dropPatches(gray: Uint8Array, width: number, tallest: number) {
  const seen = new Uint8Array(gray.length);
  const patch = new Int32Array(gray.length);
  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] > 230) continue;
    let count = 1;
    patch[0] = start;
    seen[start] = 1;
    let low = start;
    let high = start;
    for (let next = 0; next < count; next++) {
      const at = patch[next];
      if (at < low) low = at;
      if (at > high) high = at;
      const x = at % width;
      const visit = (to: number) => {
        if (seen[to] || gray[to] > 230) return;
        seen[to] = 1;
        patch[count++] = to;
      };
      if (x > 0) visit(at - 1);
      if (x < width - 1) visit(at + 1);
      if (at >= width) visit(at - width);
      if (at + width < gray.length) visit(at + width);
    }
    const height = Math.floor(high / width) - Math.floor(low / width) + 1;
    if (height <= tallest) continue;
    for (let i = 0; i < count; i++) gray[patch[i]] = 255;
  }
  return gray;
}
