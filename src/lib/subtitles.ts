export type Sentence = { text: string; start: number; end: number };

const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?`;
const arrowLine = new RegExp(String.raw`^${TIME}\s*-->\s*${TIME}`);
// Bản chép lời của YouTube: "0:03" đứng riêng một dòng hoặc đứng trước lời
const stampLine = new RegExp(String.raw`^\[?${TIME}\]?(?:\s+(.*))?$`);
// YouTube chèn thêm dòng "3 giây" / "1 minute, 5 seconds" cho trình đọc màn hình
const spokenTime =
  /^(?:\d+\s*(?:giờ|phút|giây|hours?|minutes?|seconds?)(?:,|\s)*)+$/iu;
const abbreviation =
  /\b(?:Mr|Mrs|Ms|Dr|St|Prof|vs|etc|e\.g|i\.e|a\.m|p\.m)\.$/i;
const sentenceEnd = /[.?!…]["'”’)\]]*$/;

const MAX_WORDS = 30;
const LAST_CUE_CHARS_PER_SECOND = 14;
// Phụ đề hay cắt sát chữ cuối, chừa thêm một chút nếu câu sau chưa bắt đầu
const TAIL_SECONDS = 0.2;

function toSeconds(parts: (string | undefined)[]) {
  const [hours, minutes, seconds, fraction] = parts;
  return (
    Number(hours ?? 0) * 3600 +
    Number(minutes) * 60 +
    Number(seconds) +
    Number(`0.${fraction ?? 0}`)
  );
}

const round = (value: number) => Math.round(value * 100) / 100;

function cleanText(text: string) {
  return text
    .replace(/<[^>]*>|\{\\[^}]*\}/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\[[^\]]*\]|♪/g, " ")
    .replace(/(^|\s)(?:>>+|-)\s+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function readCues(text: string): Sentence[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim());
  const cues: Sentence[] = [];

  if (lines.some((line) => arrowLine.test(line))) {
    // File .srt hoặc .vtt
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(arrowLine);
      if (!match) continue;
      const words: string[] = [];
      while (lines[i + 1] && !arrowLine.test(lines[i + 1]))
        words.push(lines[++i]);
      cues.push({
        text: cleanText(words.join(" ")),
        start: toSeconds(match.slice(1, 5)),
        end: toSeconds(match.slice(5, 9)),
      });
    }
  } else {
    let current: Sentence | undefined;
    for (const line of lines) {
      const match = line.match(stampLine);
      if (match) {
        const start = toSeconds(match.slice(1, 5));
        if (current) current.end = start;
        current = { text: match[5] ?? "", start, end: start };
        cues.push(current);
      } else if (current && line && !spokenTime.test(line)) {
        current.text += ` ${line}`;
      }
    }
    for (const cue of cues) cue.text = cleanText(cue.text);
    if (current) {
      current.end =
        current.start + 1 + current.text.length / LAST_CUE_CHARS_PER_SECOND;
    }
  }

  const spoken = cues
    .filter((cue) => cue.text && cue.end > cue.start)
    .sort((a, b) => a.start - b.start);
  // Phụ đề tự động của YouTube có các dòng gối lên nhau
  spoken.forEach((cue, index) => {
    const next = spoken[index + 1];
    if (next && next.start > cue.start) cue.end = Math.min(cue.end, next.start);
  });
  return spoken;
}

// Cắt một dòng phụ đề thành các mẩu, mỗi mẩu kết thúc ở dấu câu (trừ mẩu cuối)
function splitAtStops(text: string) {
  const pieces: string[] = [];
  let piece = "";
  for (const word of text.split(" ")) {
    piece = piece ? `${piece} ${word}` : word;
    if (sentenceEnd.test(piece) && !abbreviation.test(piece)) {
      pieces.push(piece);
      piece = "";
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

export function parseSubtitles(text: string): Sentence[] {
  return joinCues(readCues(text));
}

export function joinCues(cues: Sentence[]): Sentence[] {
  // Phụ đề không có dấu câu thì mỗi dòng là một câu
  const punctuated = cues.some((cue) =>
    splitAtStops(cue.text).some((p) => sentenceEnd.test(p)),
  );
  const sentences: Sentence[] = [];
  let open: Sentence | null = null;

  for (const cue of cues) {
    const perCharacter = (cue.end - cue.start) / cue.text.length;
    let offset = 0;
    for (const piece of splitAtStops(cue.text)) {
      const start = cue.start + offset * perCharacter;
      offset += piece.length;
      const end = Math.min(cue.end, cue.start + offset * perCharacter);
      offset += 1;
      open = open
        ? { text: `${open.text} ${piece}`, start: open.start, end }
        : { text: piece, start, end };
      const finished: boolean =
        !punctuated ||
        (sentenceEnd.test(piece) && !abbreviation.test(piece)) ||
        open.text.split(" ").length >= MAX_WORDS;
      if (finished) {
        sentences.push(open);
        open = null;
      }
    }
  }
  if (open) sentences.push(open);

  return sentences.map((sentence, index) => {
    const next = sentences[index + 1];
    const tail = sentence.end + TAIL_SECONDS;
    return {
      text: sentence.text,
      start: round(sentence.start),
      end: round(
        next ? Math.max(sentence.end, Math.min(tail, next.start)) : tail,
      ),
    };
  });
}

// Từ hay đứng đầu câu. Không tính tên riêng và chữ I vì giữa câu cũng viết hoa.
const opener =
  /^(?:we|you|he|she|it|they|the|a|an|this|that|these|those|there|here|and|but|so|or|then|like|yeah|yes|no|not|in|on|at|for|from|if|as|my|our|your|his|her|their|what|when|where|why|how|who|because|is|are|do|does|did|can|let|now|well|okay|oh|just|some|all|also|people|first|second|third|with|to|don|its?|after|before|while|during|once|every|each|many|most|more|one|two|three|only|even|still|maybe|today|decades|years|great|right|welcome|thanks?|please|hello|hi|hey|look)$/i;

// Dấu chấm rất nhỏ nên có khi không đọc được. Dòng sau mở đầu một câu mới thì dòng trước đã hết câu.
export function closeSentences(cues: Sentence[]): Sentence[] {
  return cues.map((cue, index) => {
    const next = cues[index + 1]?.text.match(/^\p{Lu}\p{L}*/u)?.[0];
    const isOpen = /[\p{L}\p{N}]$/u.test(cue.text);
    return isOpen && next && opener.test(next)
      ? { ...cue, text: `${cue.text}.` }
      : cue;
  });
}

// Chữ đọc được trên một hình của video, "" là không có phụ đề
// strange: số từ lạ, thường là đọc sai
export type Reading = {
  time: number;
  text: string;
  confidence: number;
  strange: number;
};

const letters = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Hai lần đọc cùng một phụ đề có thể lệch nhau vài chữ. So theo từng cặp chữ cái liền nhau.
function sameSubtitle(a: string, b: string) {
  if (a === b || a.startsWith(b) || b.startsWith(a)) return true;
  // Có hình chỉ đọc được một trong hai dòng của phụ đề
  if (Math.min(a.length, b.length) >= 6 && (a.includes(b) || b.includes(a))) {
    return true;
  }
  const pairs = (text: string) =>
    Array.from({ length: text.length - 1 }, (_, i) => text.slice(i, i + 2));
  const left = pairs(b);
  let shared = 0;
  for (const pair of pairs(a)) {
    const found = left.indexOf(pair);
    if (found < 0) continue;
    left.splice(found, 1);
    shared++;
  }
  const shorter = Math.min(a.length, b.length) - 1;
  if (shorter >= 12 && shared / shorter > 0.88) return true;
  return (2 * shared) / Math.max(1, a.length + b.length - 2) > 0.7;
}

export const isSameText = (a: string, b: string) =>
  letters(a) !== "" && sameSubtitle(letters(a), letters(b));

// Nét mảnh bị mất thì từ vỡ thành chữ cái lẻ: peop e
const brokenWords = (text: string) =>
  text.split(" ").filter((word) => /^[b-hj-np-z]$/i.test(letters(word))).length;

// Một phụ đề đọc ở nhiều hình, mỗi hình có thể sai một từ khác nhau. Chọn số từ đáng tin
// nhất rồi bỏ phiếu cho từng từ. Phụ đề hiện dần từng chữ thì chỉ xét các bản đầy đủ.
function bestText(readings: Reading[]) {
  const longest = Math.max(...readings.map(({ text }) => text.length));
  const ballots = readings
    .filter(({ text }) => text.length >= longest * 0.9)
    .map(({ text, confidence, strange }) => ({
      words: text.split(" "),
      weight: (1 + confidence / 100) / 4 ** (strange + brokenWords(text)),
    }));
  const pick = <T>(votes: [T, number][]) => {
    const total = new Map<T, number>();
    for (const [value, weight] of votes) {
      total.set(value, (total.get(value) ?? 0) + weight);
    }
    return [...total].sort((a, b) => b[1] - a[1])[0][0];
  };
  const length = pick(ballots.map((b) => [b.words.length, b.weight]));
  const agreed = ballots.filter(({ words }) => words.length === length);
  const best = Array.from({ length }, (_, i) =>
    pick(agreed.map(({ words, weight }) => [words[i], weight])),
  ).join(" ");
  if (/[.?!,]["']?$/.test(best)) return best;
  // Dấu câu cuối dòng rất nhỏ, hình này sót thì hình khác vẫn thấy
  const lastWord = letters(best.split(" ").at(-1)!);
  const mark = readings
    .map(({ text }) => text.match(/([\p{L}\p{N}']+)([.?!,])$/u))
    .find((found) => found && letters(found[1]) === lastWord)?.[2];
  return best + (mark ?? "");
}

// So với bản đầy đủ nhất, vì bản đọc sót chỉ còn một từ thì giống cả dòng trước lẫn dòng sau
const fullest = (group: Reading[]) =>
  group
    .map(({ text }) => letters(text))
    .reduce((a, b) => (b.length > a.length ? b : a));

// Gom các hình liên tiếp có cùng phụ đề thành một dòng có giờ bắt đầu và kết thúc
export function groupReadings(readings: Reading[], step: number): Sentence[] {
  const groups: Reading[][] = [];
  for (const reading of readings) {
    const now = letters(reading.text);
    if (!now) continue;
    const last = groups.at(-1);
    const before = last?.at(-1);
    // Lỡ không đọc được một hình ở giữa thì vẫn là cùng một dòng. Lời dài mà y hệt thì
    // sót vài hình cũng vậy.
    const gap = now.length >= 20 ? step * 4 : step * 2;
    if (
      last &&
      before &&
      reading.time - before.time <= gap + 0.01 &&
      sameSubtitle(fullest(last), now)
    ) {
      last.push(reading);
    } else {
      groups.push([reading]);
    }
  }
  return groups.map((group) => ({
    text: bestText(group),
    start: group[0].time,
    end: group[group.length - 1].time + step,
  }));
}

const LONG_WORDS = 14;
const MIN_WORDS = 4;

// Câu dài quá thì học sinh khó nói lại, nên cắt đôi ở dấu phẩy hoặc trước từ nối
export function cutLongSentences(sentences: Sentence[]): Sentence[] {
  return sentences.flatMap((sentence): Sentence[] => {
    const words = sentence.text.split(" ");
    if (words.length <= LONG_WORDS) return [sentence];
    const places = words
      .map((word, index) => ({
        index,
        comma: /[,;:]$/.test(words[index - 1] ?? ""),
        joins:
          /^(?:and|but|or|so|because|when|while|if|which|who|that|where|before|after|although)$/i.test(
            word,
          ),
      }))
      .filter(
        ({ index, comma, joins }) =>
          (comma || joins) &&
          index >= MIN_WORDS &&
          words.length - index >= MIN_WORDS,
      );
    if (places.length === 0) return [sentence];
    const off = (place: { index: number; comma: boolean }) =>
      Math.abs(place.index - words.length / 2) - (place.comma ? 3 : 0);
    const { index } = places.sort((a, b) => off(a) - off(b))[0];
    const first = words.slice(0, index).join(" ");
    const middle = round(
      sentence.start +
        ((sentence.end - sentence.start) * first.length) / sentence.text.length,
    );
    return cutLongSentences([
      { text: first, start: sentence.start, end: middle },
      { text: words.slice(index).join(" "), start: middle, end: sentence.end },
    ]);
  });
}

// Nhận link YouTube các kiểu (watch, youtu.be, shorts, embed) hoặc mã video
export function youTubeId(value: string): string | null {
  const text = value.trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(?:www|m|music)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (host === "youtu.be") id = parts[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = ["shorts", "embed", "live"].includes(parts[0])
      ? parts[1]
      : url.searchParams.get("v");
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function formatTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
