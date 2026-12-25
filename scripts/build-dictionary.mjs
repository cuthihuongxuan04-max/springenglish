// Ghép dictionary/*.txt thành public/dictionary/<hai chữ đầu>.json
// Chạy: node scripts/build-dictionary.mjs
// Mỗi dòng: từ|phiên âm|nghĩa|nghĩa... Nghĩa bắt đầu bằng n, v, a, r, p, c thì là từ loại.
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";

const kinds = {
  n: "danh từ",
  v: "động từ",
  a: "tính từ",
  r: "trạng từ",
  p: "giới từ",
  c: "liên từ",
};
const source = new URL("../dictionary/", import.meta.url);
const target = new URL("../public/dictionary/", import.meta.url);

const words = new Map();
for (const file of readdirSync(source).sort()) {
  if (!file.endsWith(".txt")) continue;
  const lines = readFileSync(new URL(file, source), "utf8").split("\n");
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const [word, ipa, ...meanings] = line.split("|");
    if (!/^[a-z]{2}[a-z' -]*$/.test(word) || meanings.length === 0) {
      throw new Error(`${file}:${index + 1} sai dạng: ${line}`);
    }
    // Từ đã có ở file trước thì giữ bản đó
    if (words.has(word)) continue;
    words.set(word, [
      ipa,
      ...meanings.map((meaning) =>
        meaning.replace(/^((?:[nvarpc], )*[nvarpc]) (?=\S)/, (whole, list) => {
          const names = list.split(", ").map((kind) => kinds[kind]);
          return `(${names.join(", ")}) `;
        }),
      ),
    ]);
  }
}

const shards = {};
for (const word of [...words.keys()].sort()) {
  (shards[word.slice(0, 2)] ??= {})[word] = words.get(word);
}
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const [name, shard] of Object.entries(shards)) {
  writeFileSync(new URL(`${name}.json`, target), JSON.stringify(shard));
}
console.log(`${words.size} từ, ${Object.keys(shards).length} file`);
