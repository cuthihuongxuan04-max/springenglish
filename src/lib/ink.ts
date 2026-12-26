// Bộ đọc cần chữ đậm trên nền sáng, nên phụ đề trắng hoặc vàng được lọc riêng ra trước.
// bright chỉ lấy màu trắng tinh, dùng khi cảnh cũng có áo hoặc tường trắng.
// outlined lấy chữ sáng có viền tối, cả chữ trắng lẫn từ được tô vàng trong cùng một câu.
// outlinedSoft cũng vậy nhưng cho chữ trắng hơi xỉn.
export type Look =
  "plain" | "white" | "bright" | "yellow" | "outlined" | "outlinedSoft";
export const looks: Look[] = [
  "outlined",
  "outlinedSoft",
  "white",
  "bright",
  "plain",
  "yellow",
];
const isOutlined = (look: Look) =>
  look === "outlined" || look === "outlinedSoft";

const DARK = 70;

function shade(look: Look, red: number, green: number, blue: number) {
  if (look === "plain") return 0.3 * red + 0.59 * green + 0.11 * blue;
  const low = Math.min(red, green, blue);
  // Trắng, vàng, xanh lá tươi đều sáng; da người và cà chua thì không
  const second = red + green + blue - low - Math.max(red, green, blue);
  const vivid = Math.max(second, green * 0.9);
  const ink = {
    white: (low - 115) * 1.8,
    bright: (low - 190) * 4,
    yellow: (Math.min(red, green) - 0.6 * blue - 100) * 2.5,
    outlined: (vivid - 165) * 3.2,
    outlinedSoft: (vivid * 1.09 - 165) * 3.2,
  }[look];
  return 255 - Math.max(0, Math.min(255, ink));
}

// Các điểm có điểm đánh dấu nằm cách không quá reach, tính riêng theo hàng rồi theo cột
function spread(marks: Uint8Array, width: number, reach: number) {
  const pass = (from: Uint8Array, step: number, length: number) => {
    const to = new Uint8Array(from.length);
    for (let line = 0; line < from.length / length; line++) {
      const first = step === 1 ? line * width : line;
      let last = -Infinity;
      for (let i = 0; i < length; i++) {
        if (from[first + i * step]) last = i;
        if (i - last <= reach) to[first + i * step] = 1;
      }
      last = Infinity;
      for (let i = length - 1; i >= 0; i--) {
        if (from[first + i * step]) last = i;
        if (last - i <= reach) to[first + i * step] = 1;
      }
    }
    return to;
  };
  return pass(pass(marks, 1, width), width, marks.length / width);
}

// Một mảng các điểm mực liền nhau. darkest là điểm đậm nhất, 0 là đen.
type Patch = {
  points: Int32Array;
  left: number;
  right: number;
  top: number;
  bottom: number;
  darkest: number;
};
const heightOf = ({ top, bottom }: Patch) => bottom - top + 1;

function findPatches(gray: Uint8Array, width: number) {
  const seen = new Uint8Array(gray.length);
  const queue = new Int32Array(gray.length);
  const patches: Patch[] = [];
  let used = 0;
  const visit = (to: number) => {
    if (seen[to] || gray[to] > 230) return;
    seen[to] = 1;
    queue[used++] = to;
  };
  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] > 230) continue;
    const first = used;
    const top = Math.floor(start / width);
    let [left, right, bottom, darkest] = [width, 0, top, 255];
    visit(start);
    for (let next = first; next < used; next++) {
      const at = queue[next];
      const x = at % width;
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.max(bottom, Math.floor(at / width));
      darkest = Math.min(darkest, gray[at]);
      if (x > 0) visit(at - 1);
      if (x < width - 1) visit(at + 1);
      if (at >= width) visit(at - width);
      if (at + width < gray.length) visit(at + width);
    }
    const points = queue.subarray(first, used);
    patches.push({ points, left, right, top, bottom, darkest });
  }
  return patches;
}

// Giữ các mảng đậm, cùng với nét mảnh (chữ i, l, dấu câu) nằm cùng hàng và sát mảng đậm.
// Các vệt nhạt còn lại là cảnh nền hoặc viền bảng tên.
function letterPatches(patches: Patch[], tallest: number) {
  const strong = patches.filter(
    (patch) => patch.darkest <= 25 && heightOf(patch) > tallest * 0.2,
  );
  // Chia theo cột để khỏi phải so mọi mảng với nhau
  const columns = new Map<number, Patch[]>();
  const columnOf = (x: number) => Math.floor(x / tallest);
  for (const patch of strong) {
    if (heightOf(patch) <= tallest * 0.3) continue;
    for (let c = columnOf(patch.left); c <= columnOf(patch.right); c++) {
      columns.set(c, [...(columns.get(c) ?? []), patch]);
    }
  }
  const gap = tallest * 0.35;
  const isBeside = (patch: Patch) => {
    for (
      let c = columnOf(patch.left - gap);
      c <= columnOf(patch.right + gap);
      c++
    ) {
      const beside = columns
        .get(c)
        ?.some(
          (letter) =>
            letter.left - patch.right <= gap &&
            patch.left - letter.right <= gap &&
            patch.top >= letter.top - tallest * 0.08 &&
            patch.bottom <= letter.bottom + tallest * 0.12,
        );
      if (beside) return true;
    }
    return false;
  };
  const kept = new Set(strong);
  return patches.filter((patch) => {
    if (kept.has(patch)) return true;
    const isThin = patch.right - patch.left < tallest * 0.2;
    const height = heightOf(patch);
    // Dấu câu nhỏ và nét đứng của chữ i, l thường nhạt hơn các chữ khác
    const palest = !isThin
      ? 60
      : height <= tallest * 0.2
        ? 150
        : height > tallest * 0.35
          ? 170
          : 60;
    return patch.darkest <= palest && isBeside(patch);
  });
}

// Ảnh màu thành ảnh xám: 0 là nét chữ, 255 là nền. tallest là chiều cao tối đa của một chữ cái.
export function toInk(
  data: ArrayLike<number>,
  look: Look,
  width: number,
  tallest: number,
) {
  const gray = new Uint8Array(data.length / 4);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = shade(look, data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  if (look === "plain") return gray;
  if (isOutlined(look)) {
    const dark = new Uint8Array(gray.length);
    for (let i = 0; i < dark.length; i++) {
      const light =
        0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
      if (light < DARK) dark[i] = 1;
    }
    const near = spread(dark, width, Math.max(3, Math.round(tallest / 10)));
    for (let i = 0; i < gray.length; i++) if (!near[i]) gray[i] = 255;
  }
  const patches = findPatches(gray, width);
  const wipe = ({ points }: Patch) => {
    for (const at of points) gray[at] = 255;
  };
  const small = patches.filter((patch) => heightOf(patch) <= tallest);
  const kept = new Set(
    isOutlined(look) ? letterPatches(small, tallest) : small,
  );
  for (const patch of patches) if (!kept.has(patch)) wipe(patch);
  return gray;
}
