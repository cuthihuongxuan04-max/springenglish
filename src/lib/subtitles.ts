export type Sentence = { text: string; start: number; end: number };

const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?`;
const arrowLine = new RegExp(String.raw`^${TIME}\s*-->\s*${TIME}`);
// Bản chép lời của YouTube: "0:03" đứng riêng một dòng hoặc đứng trước lời
const stampLine = new RegExp(String.raw`^\[?${TIME}\]?(?:\s+(.*))?$`);
// YouTube chèn thêm dòng "3 giây" / "1 minute, 5 seconds" cho trình đọc màn hình
const spokenTime =
  /^(?:\d+\s*(?:giờ|phút|giây|hours?|minutes?|seconds?)(?:,|\s)*)+$/iu;
const abbreviation = /\b(?:Mr|Mrs|Ms|Dr|St|Prof|vs|etc|e\.g|i\.e|a\.m|p\.m)\.$/i;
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

export function readCues(text: string): Sentence[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim());
  const cues: Sentence[] = [];

  if (lines.some((line) => arrowLine.test(line))) {
    // File .srt hoặc .vtt
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(arrowLine);
      if (!match) continue;
      const words: string[] = [];
      while (lines[i + 1] && !arrowLine.test(lines[i + 1])) words.push(lines[++i]);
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
  const cues = readCues(text);
  // Phụ đề không có dấu câu thì mỗi dòng là một câu
  const punctuated = cues.some((cue) => splitAtStops(cue.text).some((p) => sentenceEnd.test(p)));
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
  return addTails(sentences);
}

function addTails(sentences: Sentence[]) {
  return sentences.map((sentence, index) => {
    const next = sentences[index + 1];
    const tail = sentence.end + TAIL_SECONDS;
    return {
      text: sentence.text,
      start: round(sentence.start),
      end: round(next ? Math.max(sentence.end, Math.min(tail, next.start)) : tail),
    };
  });
}

// Mỗi lần gửi AI một đoạn chừng này hình
export const FRAMES_PER_CALL = 80;

// AI đọc từng đoạn video riêng, nên phụ đề nằm vắt qua hai đoạn sẽ bị đọc thành hai lần.
// times: giờ của mọi hình đã gửi, phụ đề còn hiện tới hình kế tiếp.
export function joinReadCues(
  cues: { text: string; from: number; to: number }[],
  times: number[],
  step: number,
): Sentence[] {
  const joined: Sentence[] = [];
  for (const { text, from, to } of cues.toSorted((a, b) => a.from - b.from)) {
    const clean = cleanText(text);
    if (!clean) continue;
    const end = times.find((time) => time > to) ?? to + step;
    const before = joined.at(-1);
    if (before && before.text === clean && from - before.end <= step) {
      before.end = Math.max(before.end, end);
      continue;
    }
    if (before) before.end = Math.min(before.end, Math.max(from, before.start + 0.1));
    joined.push({ text: clean, start: from, end: Math.max(end, from + 0.1) });
  }
  return joined;
}

const plainWord = (word: string) =>
  word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
// AI lỡ bỏ sót vài từ thì dò tiếp trong chừng này từ kế sau
const LOOK_AHEAD = 12;
const MIN_MATCHED = 0.7;

// Tìm giờ cho các câu AI vừa tách bằng cách dò từng từ trong phụ đề gốc. Trả về null khi
// câu của AI không khớp với phụ đề.
export function timeSentences(
  cues: Sentence[],
  texts: string[],
): Sentence[] | null {
  const words = cues.flatMap(({ text, start, end }) => {
    const perCharacter = (end - start) / text.length;
    let offset = 0;
    return text.split(" ").map((word) => {
      const from = start + offset * perCharacter;
      offset += word.length + 1;
      return {
        word: plainWord(word),
        start: from,
        end: Math.min(end, from + word.length * perCharacter),
      };
    });
  });
  const spoken = words.filter(({ word }) => word);
  const sentences: Sentence[] = [];
  let next = 0;
  let matched = 0;
  for (const raw of texts) {
    const text = raw.replace(/\s+/g, " ").trim();
    let first: number | undefined;
    for (const word of text.split(" ").map(plainWord)) {
      if (!word) continue;
      const found = spoken
        .slice(next, next + LOOK_AHEAD)
        .findIndex((item) => item.word === word);
      if (found < 0) continue;
      next += found + 1;
      matched++;
      first ??= next - 1;
    }
    if (first === undefined) continue;
    sentences.push({
      text,
      start: spoken[first].start,
      end: spoken[next - 1].end,
    });
  }
  if (sentences.length === 0 || matched < spoken.length * MIN_MATCHED) return null;
  return addTails(sentences);
}

export type Loudness = { levels: number[]; step: number };

const SEARCH_SECONDS = 0.5;
const MIN_PIECE_SECONDS = 0.4;

// Phụ đề hiện sớm hay muộn hơn tiếng nói một chút, nên dời chỗ cắt tới lúc im nhất gần đó
export function cutAtSilence(
  sentences: Sentence[],
  { levels, step }: Loudness,
): Sentence[] {
  const loud = levels.toSorted((a, b) => a - b)[Math.floor(levels.length * 0.9)];
  if (!loud) return sentences;
  const quietest = (from: number, to: number, near: number) => {
    let best = near;
    let lowest = Infinity;
    const last = Math.min(Math.floor(to / step), levels.length - 1);
    for (let i = Math.max(0, Math.ceil(from / step)); i <= last; i++) {
      // Trung bình 5 mức để không cắt vào khe rất ngắn giữa hai âm
      const around = levels.slice(Math.max(0, i - 2), i + 3);
      const level = around.reduce((sum, item) => sum + item, 0) / around.length;
      const score = level / loud + 0.1 * Math.abs(i * step - near);
      if (score < lowest) {
        lowest = score;
        best = i * step;
      }
    }
    return round(best);
  };

  const cut = sentences.map((item) => ({ ...item }));
  cut.forEach((item, index) => {
    const before = cut[index - 1];
    const from = item.start - SEARCH_SECONDS;
    const to = Math.min(item.start + SEARCH_SECONDS, item.end - MIN_PIECE_SECONDS);
    if (before && item.start - before.end < SEARCH_SECONDS) {
      const near = (before.end + item.start) / 2;
      const place = quietest(
        Math.max(before.end - SEARCH_SECONDS, before.start + MIN_PIECE_SECONDS),
        to,
        near,
      );
      before.end = place;
      item.start = place;
      return;
    }
    if (before) {
      before.end = quietest(before.end, before.end + SEARCH_SECONDS, before.end);
    }
    item.start = quietest(Math.max(from, before?.end ?? 0), to, item.start);
  });
  const last = cut.at(-1);
  if (last) last.end = quietest(last.end, last.end + SEARCH_SECONDS, last.end);
  return cut;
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
