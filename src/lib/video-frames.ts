import type { Scheduler, Worker } from "tesseract.js";
import { countWords } from "@/lib/dictionary";
import { VideoError } from "@/lib/lesson-video";
import {
  groupReadings,
  type Loudness,
  type Reading,
  type Sentence,
} from "@/lib/subtitles";

const MAX_SECONDS = 10 * 60;
const STEP = 0.5;
const SEEK_TIMEOUT = 10_000;
// Chữ to vừa phải thì bộ đọc mới đọc đúng. Mỗi hình một cỡ, vì cỡ này đọc sai thì cỡ kia
// thường đọc đúng.
const LONG_SIDES = [1280, 1440, 1120];
const SAMPLES = 12;
const MIN_CONFIDENCE = 60;
const SURE_CONFIDENCE = 88;
const MAX_WORKERS = 4;
const SAMPLE_RATE = 8000;
const LEVEL_SECONDS = 0.02;

// Bộ đọc cần chữ đậm trên nền sáng, nên phụ đề trắng hoặc vàng được lọc riêng ra trước
type Look = "plain" | "white" | "yellow";
const looks: Look[] = ["white", "plain", "yellow"];
type Line = {
  text: string;
  confidence: number;
  strange: number;
  top: number;
  bottom: number;
};
// top và height tính theo phần của chiều cao hình
type Band = { top: number; height: number };

function wait(target: EventTarget, name: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const fail = () => reject(new VideoError("Không đọc được video này."));
    const timer = setTimeout(fail, SEEK_TIMEOUT);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    target.addEventListener(name, done, { once: true });
    target.addEventListener("error", fail, { once: true });
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });
}

function shade(look: Look, red: number, green: number, blue: number) {
  if (look === "plain") return 0.3 * red + 0.59 * green + 0.11 * blue;
  const ink =
    look === "white"
      ? (Math.min(red, green, blue) - 115) * 1.8
      : (Math.min(red, green) - 0.6 * blue - 100) * 2.5;
  return 255 - Math.max(0, Math.min(255, ink));
}

// Chụp hình đang hiện của video, chỉ lấy dải có phụ đề nếu đã biết.
// Trả về ảnh xám dạng PGM. Không dùng toBlob vì trình duyệt làm việc đó rất chậm khi trang bị che.
function takeShot(
  video: HTMLVideoElement,
  look: Look,
  longSide: number,
  band: Band = { top: 0, height: 1 },
) {
  const scale = longSide / Math.max(video.videoWidth, video.videoHeight);
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round(band.height * height);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(video, 0, -Math.round(band.top * height), width, height);
  const { data } = context.getImageData(0, 0, width, canvas.height);
  const gray = new Uint8Array(width * canvas.height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = shade(look, data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  const picture = new Blob([`P5\n${width} ${canvas.height}\n255\n`, gray]);
  return { picture, height };
}

const tidy = (text: string) =>
  text
    .replace(/[|¦]/g, "I")
    .replace(/(^|\s)l(?=\s|')/g, "$1I")
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/^[^\p{L}\p{N}"'(]+/u, "")
    .replace(/\s+/g, " ")
    .trim();

// Vệt sáng trong cảnh hay bị đọc thành vài ký tự rác ở hai đầu dòng
function isJunk({ text, confidence }: { text: string; confidence: number }) {
  const plain = text.replace(/[^\p{L}\p{N}]/gu, "");
  if (!plain || confidence < 40) return true;
  if (plain.length > 2 || confidence >= 75) return false;
  return !/^(?:am|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|oh|on|or|so|to|up|us|we)$/i.test(
    plain,
  );
}

async function readLines(scheduler: Scheduler, picture: Blob): Promise<Line[]> {
  const { data } = await scheduler.addJob(
    "recognize",
    picture,
    {},
    {
      blocks: true,
      text: false,
    },
  );
  const lines = (data.blocks ?? [])
    .flatMap((block) => block.paragraphs)
    .flatMap((paragraph) => paragraph.lines)
    .map((line) => {
      const first = line.words.findIndex((word) => !isJunk(word));
      const last = line.words.findLastIndex((word) => !isJunk(word));
      const words = first < 0 ? [] : line.words.slice(first, last + 1);
      return {
        text: tidy(words.map(({ text }) => text).join(" ")),
        confidence:
          words.reduce((sum, { confidence }) => sum + confidence, 0) /
          Math.max(1, words.length),
        top: line.bbox.y0,
        bottom: line.bbox.y1,
      };
    })
    .filter(
      ({ text, confidence }) =>
        confidence >= MIN_CONFIDENCE && /\p{L}/u.test(text),
    );
  const counted = await Promise.all(
    lines.map(async (line) => ({ ...line, ...(await countWords(line.text)) })),
  );
  // Đọc rất rõ thì giữ luôn, ví dụ dòng chỉ có một tên riêng
  return counted.filter(
    ({ text, confidence, known, strange }) =>
      (confidence >= SURE_CONFIDENCE && /^[ -~]+$/.test(text)) ||
      (known > 0 && known >= strange),
  );
}

const wordCount = (text: string) => text.split(" ").length;

// Dải ngang có nhiều chữ nhất qua các hình xem thử
function findBand(lines: Line[], height: number): Band {
  const rows = 40;
  const weights = Array<number>(rows).fill(0);
  const rowOf = (y: number) =>
    Math.max(0, Math.min(rows - 1, Math.floor((y / height) * rows)));
  for (const { text, top, bottom } of lines) {
    for (let row = rowOf(top); row <= rowOf(bottom); row++) {
      weights[row] += wordCount(text);
    }
  }
  const most = Math.max(...weights);
  let first = weights.indexOf(most);
  let last = first;
  while (first > 0 && weights[first - 1] > most * 0.1) first--;
  while (last < rows - 1 && weights[last + 1] > most * 0.1) last++;
  // Chừa thêm hai hàng mỗi bên, vì hình xem thử có thể chưa gặp phụ đề dài nhất
  const top = Math.max(0, first - 2) / rows;
  return { top, height: Math.min(rows, last + 3) / rows - top };
}

async function startReaders() {
  const { createScheduler, createWorker, OEM } = await import("tesseract.js");
  const scheduler = createScheduler();
  const count = Math.max(
    1,
    Math.min(MAX_WORKERS, (navigator.hardwareConcurrency || 2) - 1),
  );
  const workers: Worker[] = await Promise.all(
    Array.from({ length: count }, () =>
      createWorker("eng", OEM.LSTM_ONLY, {
        workerPath: `${location.origin}/ocr/worker.min.js`,
        corePath: `${location.origin}/ocr/tesseract-core-simd-lstm.wasm.js`,
        langPath: `${location.origin}/ocr`,
      }),
    ),
  );
  workers.forEach((worker) => scheduler.addWorker(worker));
  return { scheduler, workers };
}

// Đọc phụ đề hiện sẵn trên hình, chạy ngay trong trình duyệt nên không tốn tiền
export async function readVideoSubtitles(
  url: string,
  onProgress: (text: string) => void,
  signal: AbortSignal,
): Promise<Sentence[]> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const loaded = wait(video, "loadeddata", signal);
  video.src = url;
  let readers: Awaited<ReturnType<typeof startReaders>> | undefined;
  try {
    await loaded;
    const { duration } = video;
    if (!(duration <= MAX_SECONDS)) {
      throw new VideoError("Web chỉ đọc được video dài tối đa 10 phút.");
    }
    onProgress("Đang tải bộ đọc chữ");
    const { PSM } = await import("tesseract.js");
    readers = await startReaders();
    const { scheduler, workers } = readers;
    const setMode = (mode: (typeof PSM)[keyof typeof PSM]) =>
      Promise.all(
        workers.map((worker) =>
          worker.setParameters({ tessedit_pageseg_mode: mode }),
        ),
      );
    const seek = async (time: number) => {
      signal.throwIfAborted();
      const moved = wait(video, "seeked", signal);
      video.currentTime = time;
      await moved;
    };

    // Xem thử vài hình để biết phụ đề nằm ở đâu và màu gì
    await setMode(PSM.SPARSE_TEXT);
    const found: Record<Look, Line[][]> = { plain: [], white: [], yellow: [] };
    let height = 0;
    for (let i = 0; i < SAMPLES; i++) {
      onProgress(`Đang tìm phụ đề trên hình ${i + 1}/${SAMPLES}`);
      await seek(((i + 0.5) / SAMPLES) * duration);
      await Promise.all(
        looks.map(async (look) => {
          const shot = takeShot(video, look, LONG_SIDES[0]);
          height = shot.height;
          found[look].push(await readLines(scheduler, shot.picture));
        }),
      );
    }
    // Chữ có mặt gần như suốt video là logo hoặc tên kênh, không phải phụ đề
    const moving = (shots: Line[][]) => {
      const seen = new Map<string, number>();
      for (const { text } of shots.flat()) {
        seen.set(text, (seen.get(text) ?? 0) + 1);
      }
      return shots.flat().filter(({ text }) => seen.get(text)! <= SAMPLES / 2);
    };
    const score = (look: Look) =>
      moving(found[look]).reduce(
        (sum, { text, confidence }) => sum + wordCount(text) * confidence,
        0,
      );
    const look = looks.toSorted((a, b) => score(b) - score(a))[0];
    const lines = moving(found[look]);
    if (lines.length === 0) return [];
    const band = findBand(lines, height);

    await setMode(PSM.SINGLE_BLOCK);
    const total = Math.ceil(duration / STEP);
    const readings: Reading[] = [];
    const waiting = new Set<Promise<void>>();
    let finished = 0;
    for (let index = 0; index < total; index++) {
      const time = index * STEP;
      await seek(time);
      const { picture } = takeShot(
        video,
        look,
        LONG_SIDES[index % LONG_SIDES.length],
        band,
      );
      const job: Promise<void> = readLines(scheduler, picture).then((read) => {
        const words = read.reduce((sum, { text }) => sum + wordCount(text), 0);
        readings[index] = {
          time,
          text: read.map(({ text }) => text).join(" "),
          strange: read.reduce((sum, { strange }) => sum + strange, 0),
          confidence:
            read.reduce(
              (sum, { text, confidence }) => sum + wordCount(text) * confidence,
              0,
            ) / Math.max(1, words),
        };
        waiting.delete(job);
        finished++;
        onProgress(`Đang đọc phụ đề ${Math.floor((finished / total) * 100)}%`);
      });
      waiting.add(job);
      // Không chụp trước quá nhiều hình, kẻo đầy bộ nhớ
      if (waiting.size >= workers.length * 2) await Promise.race(waiting);
    }
    await Promise.all(waiting);
    signal.throwIfAborted();
    return groupReadings(readings, STEP);
  } finally {
    video.removeAttribute("src");
    video.load();
    await readers?.scheduler.terminate();
  }
}

// Độ to của tiếng theo thời gian. Video không có tiếng thì thôi, vẫn dùng giờ của phụ đề.
export async function readLoudness(file: Blob): Promise<Loudness | null> {
  try {
    const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
    const audio = await context.decodeAudioData(await file.arrayBuffer());
    const samples = audio.getChannelData(0);
    const size = SAMPLE_RATE * LEVEL_SECONDS;
    const levels: number[] = [];
    for (let i = 0; i + size <= samples.length; i += size) {
      let sum = 0;
      for (let j = i; j < i + size; j++) sum += samples[j] ** 2;
      levels.push(Math.sqrt(sum / size));
    }
    return { levels, step: LEVEL_SECONDS };
  } catch {
    return null;
  }
}
