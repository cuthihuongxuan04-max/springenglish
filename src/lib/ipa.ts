// 44 âm tiếng Anh theo bảng IPA (giọng Anh)
export const ipaSounds = [
  {
    label: "Nguyên âm đơn",
    symbols: ["iː", "ɪ", "ʊ", "uː", "e", "ə", "ɜː", "ɔː", "æ", "ʌ", "ɑː", "ɒ"],
  },
  {
    label: "Nguyên âm đôi",
    symbols: ["ɪə", "eɪ", "ʊə", "ɔɪ", "əʊ", "eə", "aɪ", "aʊ"],
  },
  {
    label: "Phụ âm",
    symbols: [
      "p", "b", "t", "d", "tʃ", "dʒ", "k", "ɡ",
      "f", "v", "θ", "ð", "s", "z", "ʃ", "ʒ",
      "m", "n", "ŋ", "h", "l", "r", "w", "j",
    ],
  },
];

export const ipaMarks = [
  { symbol: "/", name: "Gạch chéo đầu và cuối phiên âm" },
  { symbol: "ˈ", name: "Trọng âm chính" },
  { symbol: "ˌ", name: "Trọng âm phụ" },
];

// Phần gạch chân đôi khi gồm nhiều âm (wanted, watches, exam) hoặc không đọc (hour)
export const SILENT = "âm câm";
export const soundCombos = ["ɪd", "ɪz", "ks", "ɡz", "kw", "juː", SILENT];

const allSounds = [...ipaSounds.flatMap((group) => group.symbols), ...soundCombos];

// Chấp nhận các cách gõ khác nhau của cùng một âm; null nếu không có trong bảng
export function findSound(text: string) {
  const symbol = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/:/g, "ː")
    .replace(/g/g, "ɡ")
    .replace(/ɛ/g, "e")
    .replace(/^oʊ$/, "əʊ")
    .replace(/^i$/, "iː")
    .replace(/^u$/, "uː")
    .replace(/^câm$/, SILENT);
  return allSounds.find((item) => item === symbol) ?? null;
}
