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

function readCues(text: string): Sentence[] {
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
