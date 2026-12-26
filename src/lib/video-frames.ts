import type { Scheduler, Worker } from "tesseract.js";
import { countWords } from "@/lib/dictionary";
import { looks, toInk, type Look } from "@/lib/ink";
import { VideoError } from "@/lib/lesson-video";
import {
  learnStyle,
  looksEnglish,
  pickSubtitles,
  splitRow,
  toReading,
  type Checked,
  type Style,
} from "@/lib/subtitle-lines";
import { groupReadings, isSameText, type Sentence } from "@/lib/subtitles";

const MAX_SECONDS = 10 * 60;
const STEP = 0.5;
// Chia đôi khoảng hở mấy lần để biết đúng lúc phụ đề hiện ra và tắt đi
const TIMING_ROUNDS = 2;
const SEEK_TIMEOUT = 10_000;
// Chữ to vừa phải thì bộ đọc mới đọc đúng. Mỗi hình một cỡ, vì cỡ này đọc sai thì cỡ kia
// thường đọc đúng.
const LONG_SIDES = [1280, 1440, 1120];
const SAMPLES = 12;
const MAX_WORKERS = 4;
// Cao hơn mức này (tính theo chiều cao hình) thì không thể là một chữ cái phụ đề
const TALLEST = 0.1;
// Chỉ thử thêm cách lọc nào đọc được kha khá so với cách tốt nhất
const USEFUL_LOOK = 0.3;
const MAX_LOOKS = 3;

// top và height tính theo phần của chiều cao hình
type Band = { top: number; height: number };
type Shot = { picture: Blob; width: number; height: number; top: number };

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

// Chụp hình đang hiện của video, chỉ lấy dải có phụ đề nếu đã biết.
// Trả về ảnh xám dạng PGM. Không dùng toBlob vì trình duyệt làm việc đó rất chậm khi trang bị che.
function takeShot(
  video: HTMLVideoElement,
  look: Look,
  longSide: number,
  tallest = TALLEST,
  band: Band = { top: 0, height: 1 },
): Shot {
  const scale = longSide / Math.max(video.videoWidth, video.videoHeight);
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);
  const top = Math.round(band.top * height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.min(height - top, Math.ceil(band.height * height));
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(video, 0, -top, width, height);
  const { data } = context.getImageData(0, 0, width, canvas.height);
  const gray = toInk(data, look, width, tallest * height);
  return {
    picture: new Blob([`P5\n${width} ${canvas.height}\n255\n`, gray]),
    width,
    height,
    top,
  };
}

// Mọi dòng chữ tiếng Anh trên một hình, kèm vị trí
async function readLines(
  scheduler: Scheduler,
  { picture, width, height, top }: Shot,
): Promise<Checked[]> {
  const { data } = await scheduler.addJob(
    "recognize",
    picture,
    {},
    { blocks: true, text: false },
  );
  const lines = (data.blocks ?? [])
    .flatMap((block) => block.paragraphs)
    .flatMap((paragraph) => paragraph.lines)
    .flatMap((line) =>
      splitRow(
        line.words.map(({ text, confidence, bbox }) => ({
          text,
          confidence,
          left: bbox.x0 / width,
          right: bbox.x1 / width,
          top: (bbox.y0 + top) / height,
          bottom: (bbox.y1 + top) / height,
        })),
        width / height,
      ),
    );
  const checked = await Promise.all(
    lines.map(async (line) => ({ ...line, ...(await countWords(line.text)) })),
  );
  return checked.filter(looksEnglish);
}

// Dải ngang cần đọc. Phụ đề ở nửa dưới có lúc nhảy lên cao để nhường chỗ cho bảng tên,
// nên lấy rộng hơn chỗ đã thấy.
function findBand({ rows, size }: Style): Band {
  const highest = Math.min(...rows) - size * 2.5;
  const top = Math.max(0, highest > 0.4 ? Math.min(highest, 0.6) : highest);
  return { top, height: Math.min(1, Math.max(...rows) + size * 2.5) - top };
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
    const found: Record<Look, Checked[][]> = {
      outlined: [],
      outlinedSoft: [],
      plain: [],
      white: [],
      bright: [],
      yellow: [],
    };
    for (let i = 0; i < SAMPLES; i++) {
      onProgress(`Đang tìm phụ đề trên hình ${i + 1}/${SAMPLES}`);
      await seek(((i + 0.5) / SAMPLES) * duration);
      await Promise.all(
        looks.map(async (look) => {
          const shot = takeShot(video, look, LONG_SIDES[0]);
          found[look].push(await readLines(scheduler, shot));
        }),
      );
    }
    const ranked = looks
      .map((look) => ({ look, style: learnStyle(found[look], SAMPLES / 2) }))
      .sort((a, b) => (b.style?.weight ?? 0) - (a.style?.weight ?? 0));
    const seen = ranked[0];
    if (!seen.style) return [];
    const weakest = seen.style.weight * USEFUL_LOOK;
    const useful = ranked
      .filter(({ style }) => (style?.weight ?? 0) >= weakest)
      .map(({ look }) => look)
      .slice(0, MAX_LOOKS);
    const band = findBand(seen.style);
    const tallest = seen.style.size * 1.9;

    // Đọc nhiều hình cùng lúc, nhưng không chụp trước quá nhiều kẻo đầy bộ nhớ
    await setMode(PSM.SINGLE_BLOCK);
    const readAll = async (
      lookAt: (index: number) => Look,
      times: number[],
      label: string,
      onRead: (lines: Checked[], index: number) => void,
    ) => {
      const waiting = new Set<Promise<void>>();
      let finished = 0;
      for (const [index, time] of times.entries()) {
        await seek(time);
        const side = LONG_SIDES[index % LONG_SIDES.length];
        const shot = takeShot(video, lookAt(index), side, tallest, band);
        const job: Promise<void> = readLines(scheduler, shot).then((lines) => {
          onRead(lines, index);
          waiting.delete(job);
          finished++;
          onProgress(
            `${label} ${Math.floor((finished / times.length) * 100)}%`,
          );
        });
        waiting.add(job);
        if (waiting.size >= workers.length * 2) await Promise.race(waiting);
      }
      await Promise.all(waiting);
      signal.throwIfAborted();
    };

    const times = Array.from(
      { length: Math.ceil(duration / STEP) },
      (_, i) => i * STEP,
    );
    const shots: Checked[][] = times.map(() => []);
    const lookOf = times.map(() => seen.look);
    let picked = pickSubtitles(shots, STEP);
    // Hình nào không thấy phụ đề thì đọc lại bằng cách lọc khác, vì bảng tên hay áo trắng
    // có thể đang che mất
    for (const [round, look] of useful.entries()) {
      const missing = times.flatMap((_, i) =>
        picked.readings[i].text ? [] : [i],
      );
      const again: Checked[][] = [];
      await readAll(
        () => look,
        missing.map((i) => times[i]),
        round === 0 ? "Đang đọc phụ đề" : "Đang đọc lại chỗ còn sót",
        (lines, index) => {
          again[index] = lines;
        },
      );
      const before = picked.readings;
      const tried = shots.slice();
      missing.forEach((i, index) => {
        tried[i] = again[index];
      });
      const after = pickSubtitles(tried, STEP);
      for (const i of missing) {
        if (!after.readings[i].text || before[i].text) continue;
        shots[i] = tried[i];
        lookOf[i] = look;
      }
      picked = pickSubtitles(shots, STEP);
    }
    const { readings, style } = picked;
    const cues = groupReadings(readings, STEP);

    // Mới biết phụ đề đổi trong khoảng nửa giây nào. Xem thêm hình ở giữa để có giờ sát hơn.
    const edges = cues.flatMap((cue, index) => {
      const next = cues[index + 1];
      // Xem lại bằng đúng cách lọc đã đọc được dòng này
      const start = {
        cue,
        from: cue.start - STEP,
        to: cue.start,
        isStart: true,
        look: lookOf[Math.round(cue.start / STEP)],
      };
      const end = {
        cue,
        from: cue.end - STEP,
        to: cue.end,
        isStart: false,
        look: lookOf[Math.round(cue.end / STEP) - 1],
      };
      // Dòng sau hiện ngay thì giờ kết thúc chính là lúc dòng sau bắt đầu
      const follows = next && next.start <= cue.end;
      return [...(cue.start > 0 ? [start] : []), ...(follows ? [] : [end])];
    });
    for (let round = 0; round < TIMING_ROUNDS; round++) {
      await readAll(
        (index) => edges[index].look,
        edges.map(({ from, to }) => Math.min((from + to) / 2, duration)),
        `Đang canh giờ lần ${round + 1}/${TIMING_ROUNDS}`,
        (lines, index) => {
          const edge = edges[index];
          const middle = (edge.from + edge.to) / 2;
          const { text } = toReading(lines, style, middle);
          if (isSameText(text, edge.cue.text) === edge.isStart) {
            edge.to = middle;
          } else {
            edge.from = middle;
          }
        },
      );
    }
    for (const { cue, from, to, isStart } of edges) {
      if (isStart) cue.start = Math.max(0, from);
      else cue.end = Math.min(duration, to);
    }
    cues.forEach((cue, index) => {
      const next = cues[index + 1];
      cue.end = Math.min(cue.end, next?.start ?? duration);
    });
    return cues;
  } finally {
    video.removeAttribute("src");
    video.load();
    await readers?.scheduler.terminate();
  }
}
