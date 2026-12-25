import { VideoError } from "@/lib/lesson-video";

// Cỡ hình 480p, dọc hay ngang đều được
const MAX_PIXELS = 854 * 480;
const TARGET_BYTES = 44 * 1024 * 1024;
const AUDIO_BITS = 96_000;
const MAX_VIDEO_BITS = 1_200_000;
const MIN_VIDEO_BITS = 250_000;
const FRAMES_PER_SECOND = 30;
const mp4Types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"];

function once(target: EventTarget, name: string) {
  return new Promise<void>((resolve) =>
    target.addEventListener(name, () => resolve(), { once: true })
  );
}

// Phát lại video trong trình duyệt và ghi thành bản nhẹ hơn, nên mất đúng bằng độ dài video.
// Chạy trên máy giáo viên vì kho Supabase miễn phí không nhận file trên 50 MB.
export async function compressVideo(
  url: string,
  onProgress: (percent: number) => void,
  signal: AbortSignal
): Promise<File> {
  const type = globalThis.MediaRecorder
    ? mp4Types.find((item) => MediaRecorder.isTypeSupported(item))
    : undefined;
  if (!type) {
    throw new VideoError(
      "Trình duyệt này không nén được video. Hãy dùng Chrome bản mới nhất."
    );
  }

  const video = document.createElement("video");
  video.playsInline = true;
  video.src = url;
  await once(video, "loadeddata");
  const bits = Math.min(
    MAX_VIDEO_BITS,
    (TARGET_BYTES * 8) / video.duration - AUDIO_BITS
  );
  if (!(bits >= MIN_VIDEO_BITS)) {
    throw new VideoError(
      "Video dài quá 17 phút nên không nén đủ nhẹ được. Hãy cắt thành nhiều phần."
    );
  }

  const scale = Math.min(
    1,
    Math.sqrt(MAX_PIXELS / (video.videoWidth * video.videoHeight))
  );
  const canvas = document.createElement("canvas");
  // Chuẩn nén H.264 cần số chẵn
  canvas.width = Math.floor((video.videoWidth * scale) / 2) * 2;
  canvas.height = Math.floor((video.videoHeight * scale) / 2) * 2;
  const context = canvas.getContext("2d")!;

  const audio = new AudioContext();
  const sound = audio.createMediaStreamDestination();
  audio.createMediaElementSource(video).connect(sound);
  const stream = canvas.captureStream(FRAMES_PER_SECOND);
  stream.addTrack(sound.stream.getAudioTracks()[0]);
  const recorder = new MediaRecorder(stream, {
    mimeType: type,
    videoBitsPerSecond: bits,
    audioBitsPerSecond: AUDIO_BITS,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);

  // Không dùng requestAnimationFrame vì nó đứng lại khi cửa sổ bị che
  const draw = () => {
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    onProgress(Math.floor((video.currentTime / video.duration) * 100));
  };
  let timer: ReturnType<typeof setInterval> | undefined;
  // Tab ẩn chỉ được chạy 1 lần mỗi giây, nên tạm dừng rồi nén tiếp khi quay lại
  const followTab = () => {
    if (document.hidden) video.pause();
    else video.play().catch(() => {});
  };
  // Máy đọc không kịp thì bản ghi cũng chờ, để không có đoạn hình đứng
  const hold = () => recorder.state === "recording" && recorder.pause();
  const resume = () => recorder.state === "paused" && recorder.resume();
  for (const name of ["pause", "waiting"]) video.addEventListener(name, hold);
  video.addEventListener("playing", resume);
  document.addEventListener("visibilitychange", followTab);

  try {
    await audio.resume();
    draw();
    timer = setInterval(draw, 1000 / FRAMES_PER_SECOND);
    recorder.start(1000);
    await video.play();
    await Promise.race([
      once(video, "ended"),
      once(video, "error").then(() => {
        throw new VideoError("Không đọc hết được video này.");
      }),
      once(signal, "abort").then(() => signal.throwIfAborted()),
    ]);
    const stopped = once(recorder, "stop");
    recorder.stop();
    await stopped;
    return new File(chunks, "video.mp4", { type: "video/mp4" });
  } finally {
    document.removeEventListener("visibilitychange", followTab);
    clearInterval(timer);
    if (recorder.state !== "inactive") recorder.stop();
    video.pause();
    video.removeAttribute("src");
    stream.getTracks().forEach((track) => track.stop());
    audio.close();
  }
}
