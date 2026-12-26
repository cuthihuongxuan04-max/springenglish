import { baseForms } from "@/lib/dictionary";

const BLANK = "_____";
const TOKEN = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
// Chỗ trống trong cụm từ: "look after sb", "tell sb about sth"
const SLOTS = new Set(
  "sb sth sbs sb's somebody someone something one's".split(" "),
);
// "look it up", "tell him about the plan": giữa các từ của cụm có thể chen vài từ
const MAX_BETWEEN = 4;

// Đục từ đang học khỏi câu ví dụ, kể cả khi từ đã chia: "She looked after him" -> "She _____ _____ him".
// Không thấy từ trong câu thì trả lại nguyên câu.
export function hideWord(example: string, word: string) {
  const tokens = [...example.matchAll(TOKEN)].map((match) => ({
    at: match.index,
    text: match[0],
    forms: baseForms(match[0]),
  }));
  let targets = (
    word.toLowerCase().replace(/’/g, "'").match(TOKEN) ?? []
  ).filter((part, _, all) => all.length === 1 || !SLOTS.has(part));
  // "to be good at", "be good at": trong câu là am, is, are, 'm
  while (targets.length > 1 && /^(to|be)$/.test(targets[0])) {
    targets = targets.slice(1);
  }
  if (targets.length === 0) return example;

  const matches = (index: number, target: string) =>
    tokens[index].forms.includes(target);
  function find(start: number, between: number) {
    const found = [start];
    for (const target of targets.slice(1)) {
      let next = found[found.length - 1] + 1;
      const last = next + between;
      while (next < tokens.length && next <= last && !matches(next, target)) {
        next++;
      }
      if (next >= tokens.length || next > last) return null;
      found.push(next);
    }
    return found;
  }

  const hidden = new Set<number>();
  for (const between of [0, MAX_BETWEEN]) {
    for (let index = 0; index < tokens.length; index++) {
      if (!matches(index, targets[0])) continue;
      for (const item of find(index, between) ?? []) hidden.add(item);
    }
    if (hidden.size > 0) break;
  }

  let text = "";
  let end = 0;
  for (const index of [...hidden].sort((a, b) => a - b)) {
    const { at, text: token } = tokens[index];
    text += example.slice(end, at) + BLANK;
    end = at + token.length;
  }
  return text + example.slice(end);
}
