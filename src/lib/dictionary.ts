// Từ điển Anh - Việt nằm sẵn trên web, chia theo hai chữ cái đầu: public/dictionary/ab.json.
// Mỗi từ là [phiên âm, nghĩa, nghĩa...].
type Shard = Record<string, string[]>;
export type Entry = { word: string; ipa: string; meanings: string[] };

const irregular: Record<string, string> = Object.fromEntries(
  `was be|were be|been be|am be|is be|are be|has have|had have|did do|done do|does do|went go|gone go|said say|made make|knew know|known know|got get|gotten get|gave give|given give|found find|thought think|told tell|became become|left leave|felt feel|brought bring|began begin|begun begin|kept keep|held hold|wrote write|written write|stood stand|heard hear|meant mean|met meet|ran run|paid pay|sat sit|spoke speak|spoken speak|led lead|grew grow|grown grow|lost lose|fell fall|fallen fall|sent send|built build|understood understand|drew draw|drawn draw|broke break|broken break|spent spend|rose rise|risen rise|drove drive|driven drive|bought buy|wore wear|worn wear|chose choose|chosen choose|ate eat|eaten eat|saw see|seen see|took take|taken take|came come|taught teach|caught catch|sold sell|slept sleep|won win|sang sing|sung sing|swam swim|swum swim|flew fly|flown fly|forgot forget|forgotten forget|froze freeze|frozen freeze|hid hide|hidden hide|rode ride|ridden ride|rang ring|rung ring|shook shake|shaken shake|shot shoot|stole steal|stolen steal|stuck stick|threw throw|thrown throw|woke wake|woken wake|fought fight|fed feed|bent bend|lent lend|dealt deal|dug dig|hung hang|laid lay|lit light|sought seek|swept sweep|wept weep|better good|best good|worse bad|worst bad|children child|men man|women woman|people person|feet foot|teeth tooth|mice mouse|lives life|wives wife|knives knife|leaves leaf|shelves shelf|selves self|halves half|thieves thief|wolves wolf|loaves loaf`
    .split("|")
    .map((pair) => pair.split(" ")),
);

// Các dạng gốc có thể có: studies -> study, stopped -> stop, making -> make
export function baseForms(text: string): string[] {
  const word = text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "")
    .replace(/\s+/g, " ");
  const forms = [word];
  const add = (...items: string[]) => forms.push(...items);
  const base = word.replace(/'s$/, "");
  add(base);
  if (Object.hasOwn(irregular, base)) add(irregular[base]);
  const cut = (ending: string) =>
    base.endsWith(ending) && base.length - ending.length >= 2
      ? base.slice(0, -ending.length)
      : null;
  for (const [ending, y] of [
    ["ies", 1],
    ["ied", 1],
    ["ier", 1],
    ["iest", 1],
    ["ily", 1],
    ["s", 0],
    ["es", 0],
    ["ed", 0],
    ["ing", 0],
    ["er", 0],
    ["est", 0],
    ["ly", 0],
  ] as const) {
    const stem = cut(ending);
    if (!stem) continue;
    if (y) {
      add(`${stem}y`);
      continue;
    }
    add(stem);
    if (ending === "s" || ending === "es") continue;
    add(`${stem}e`);
    if (/([^aeiou])\1$/.test(stem)) add(stem.slice(0, -1));
  }
  return [...new Set(forms)].filter(Boolean);
}

const shards = new Map<string, Promise<Shard>>();

function loadShard(word: string): Promise<Shard> {
  const name = word.slice(0, 2);
  if (!/^[a-z]{2}$/.test(name)) return Promise.resolve({});
  let shard = shards.get(name);
  if (!shard) {
    shard = fetch(`/dictionary/${name}.json`).then((response) => {
      if (response.ok) return response.json();
      if (response.status === 404) return {};
      throw new Error("DICTIONARY_UNAVAILABLE");
    });
    // Mất mạng thì lần sau thử tải lại
    shard.catch(() => shards.delete(name));
    shards.set(name, shard);
  }
  return shard;
}

export async function lookUp(text: string): Promise<Entry | null> {
  for (const word of baseForms(text)) {
    const shard = await loadShard(word);
    if (Object.hasOwn(shard, word)) {
      const [ipa, ...meanings] = shard[word];
      return { word, ipa, meanings };
    }
  }
  return null;
}

// Từ điển chỉ có từ cần học, nên các từ quá quen thuộc phải kê riêng ở đây
const commonWords = new Set(
  `the an and or but so if as at by for from in into of off on out over to up with about after again all also always am any are because been before being between both can could did do does down each even every few first get go got had has have he her here hers him his how is it its just let like lot many may me might more most much must my need never new next no nor not now oh ok okay one only other our own please really right said same see she should some still such than thank thanks that their them then there these they thing things this those three through time too two under until us very want was we well were what when where which while who whom whose why will without would yeah yes yet you your yours back way maybe hello hi hey bye wow don doesn didn isn aren wasn weren won wouldn couldn shouldn haven hasn hadn ll ve re gonna wanna`.split(
    " ",
  ),
);

// Đếm từ tiếng Anh quen và từ lạ. Từ lạ viết hoa thường là tên riêng nên không tính.
export async function countWords(text: string) {
  const words = text.split(/[^\p{L}]+/u).filter((word) => word.length > 1);
  const found = await Promise.all(
    words.map(
      async (word) =>
        commonWords.has(word.toLowerCase()) || Boolean(await lookUp(word)),
    ),
  );
  return {
    known: found.filter(Boolean).length,
    strange: words.filter(
      (word, index) => !found[index] && !/^\p{Lu}\p{Ll}/u.test(word),
    ).length,
  };
}
