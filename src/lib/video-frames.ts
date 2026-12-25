import { VideoError } from "@/lib/lesson-video";
import {
  FRAMES_PER_CALL,
  joinReadCues,
  type Loudness,
  type Sentence,
} from "@/lib/subtitles";

const MAX_SECONDS = 10 * 60;
// Video ngắn thì xem 2 hình mỗi giây, video dài thì 1 hình để đỡ tốn tiền AI
const SHORT_SECONDS = 5 * 60;
const MAX_PIXELS = 512 * 288;
const CALLS_AT_ONCE = 3;
const SEEK_TIMEOUT = 10_000;
// Hình thu nhỏ để biết hai hình có giống hệt nhau không
const THUMB = { width: 128, height: 72 };
const THUMB_DIFFERENCE = 25;
const SAME_PIXELS = 3;
const SAMPLE_RATE = 8000;
const LEVEL_SECONDS = 0.02;

type Shot = { time: number; image: Blob };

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

function sizedCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function takeShots(
  url: string,
  onProgress: (share: number) => void,
  signal: AbortSignal,
) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const loaded = wait(video, "loadeddata", signal);
  video.src = url;
  try {
    await loaded;
    const { duration } = video;
    if (!(duration <= MAX_SECONDS)) {
      throw new VideoError("AI chỉ đọc được video dài tối đa 10 phút.");
    }
    const step = duration <= SHORT_SECONDS ? 0.5 : 1;
    const scale = Math.min(
      1,
      Math.sqrt(MAX_PIXELS / (video.videoWidth * video.videoHeight)),
    );
    const canvas = sizedCanvas(
      Math.round(video.videoWidth * scale),
      Math.round(video.videoHeight * scale),
    );
    const context = canvas.getContext("2d")!;
    const thumb = sizedCanvas(THUMB.width, THUMB.height).getContext("2d", {
      willReadFrequently: true,
    })!;
    const shots: Shot[] = [];
    let before: Uint8ClampedArray | undefined;
    for (let time = 0; time < duration; time += step) {
      signal.throwIfAborted();
      if (time > 0) {
        const moved = wait(video, "seeked", signal);
        video.currentTime = time;
        await moved;
      }
      thumb.drawImage(video, 0, 0, THUMB.width, THUMB.height);
      const { data } = thumb.getImageData(0, 0, THUMB.width, THUMB.height);
      let different = 0;
      if (before) {
        // Kênh màu xanh lá là đủ để thấy chữ thay đổi
        for (let i = 1; i < data.length; i += 4) {
          if (Math.abs(data[i] - before[i]) > THUMB_DIFFERENCE) different++;
        }
      }
      onProgress(time / duration);
      if (before && different <= SAME_PIXELS) continue;
      before = data;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.7),
      );
      if (!image) throw new VideoError("Không đọc được video này.");
      shots.push({ time, image });
    }
    return { shots, step };
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

async function readShots(shots: Shot[], signal: AbortSignal) {
  const form = new FormData();
  for (const { time, image } of shots) {
    form.append("time", String(time));
    form.append("frame", image, "frame.jpg");
  }
  const response = await fetch("/api/subtitles", {
    method: "POST",
    body: form,
    signal,
  });
  if (!response.ok) {
    throw new VideoError(
      "AI chưa đọc được phụ đề, bạn thử lại sau ít phút nhé.",
    );
  }
  const { cues } = await response.json();
  return cues as { text: string; from: number; to: number }[];
}

// Chụp hình video ngay trong trình duyệt rồi nhờ AI đọc phụ đề hiện trên hình
export async function readVideoSubtitles(
  url: string,
  onProgress: (text: string) => void,
  signal: AbortSignal,
): Promise<Sentence[]> {
  const { shots, step } = await takeShots(
    url,
    (share) => onProgress(`Đang xem video ${Math.floor(share * 100)}%`),
    signal,
  );
  const parts: Shot[][] = [];
  for (let i = 0; i < shots.length; i += FRAMES_PER_CALL) {
    parts.push(shots.slice(i, i + FRAMES_PER_CALL));
  }
  const replies: Awaited<ReturnType<typeof readShots>>[] = [];
  let next = 0;
  let finished = 0;
  const report = () =>
    onProgress(`AI đang đọc phụ đề ${finished}/${parts.length} đoạn`);
  report();
  await Promise.all(
    Array.from({ length: CALLS_AT_ONCE }, async () => {
      while (next < parts.length) {
        const index = next++;
        replies[index] = await readShots(parts[index], signal);
        finished++;
        report();
      }
    }),
  );
  return joinReadCues(
    replies.flat(),
    shots.map(({ time }) => time),
    step,
  );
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
