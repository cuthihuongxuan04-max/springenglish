import { RECORDINGS_BUCKET } from "@/lib/speaking";
import { createClient } from "@/lib/supabase/client";

export class RecordingError extends Error {}

// MP4 trước vì máy nào cũng xem được. Khoảng 3,7 MB mỗi phút.
const formats = [
  { type: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", extension: "mp4" },
  { type: "video/mp4", extension: "mp4" },
  { type: "video/webm;codecs=vp8,opus", extension: "webm" },
  { type: "video/webm", extension: "webm" },
];
const camera: MediaTrackConstraints = {
  facingMode: "user",
  width: { ideal: 480 },
  height: { ideal: 360 },
  // Đúng tốc độ gốc của camera, thấp hơn là hình bị giật
  frameRate: { ideal: 30 },
};
// Lúc quay web không phát tiếng nên không cần khử vọng, vì khử vọng dễ làm rè giọng
const microphone: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: { ideal: 1 },
};
// Không giới hạn thời gian nói. Chỉ tự dừng khi sắp chạm mức 50 MB mỗi file của kho
// (khoảng 12 phút mỗi câu), để bài đã quay vẫn lưu được.
const MAX_BYTES = 45 * 1024 * 1024;

export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    throw new RecordingError(
      "Trình duyệt này không quay video được. Nếu em mở link từ Zalo hoặc Facebook, hãy mở lại bằng Chrome hoặc Safari."
    );
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: microphone,
      video: camera,
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError") {
      throw new RecordingError(
        "Em chưa cho phép dùng camera và micro. Bấm vào biểu tượng ổ khóa cạnh địa chỉ web, cho phép Camera và Micro rồi tải lại trang."
      );
    }
    if (name === "NotFoundError") {
      throw new RecordingError(
        "Máy không có camera hoặc micro. Em dùng điện thoại hoặc laptop có camera nhé."
      );
    }
    throw new RecordingError(
      "Không mở được camera hoặc micro. Em tắt ứng dụng khác đang dùng camera rồi thử lại nhé."
    );
  }
}

// Gọi stop() để dừng; `finished` trả về bản ghi sau khi dừng và camera đã tắt
export function startRecording(stream: MediaStream): {
  stop: () => void;
  finished: Promise<Blob>;
} {
  const format = formats.find((item) => MediaRecorder.isTypeSupported(item.type));
  const recorder = new MediaRecorder(stream, {
    mimeType: format?.type,
    videoBitsPerSecond: 400_000,
    audioBitsPerSecond: 96_000,
  });
  const chunks: Blob[] = [];
  let bytes = 0;
  recorder.ondataavailable = (event) => {
    chunks.push(event.data);
    bytes += event.data.size;
    if (bytes > MAX_BYTES && recorder.state !== "inactive") recorder.stop();
  };
  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      // Kho file chỉ nhận loại file không kèm tên codec
      resolve(new Blob(chunks, { type: recorder.mimeType.split(";")[0] }));
    };
  });
  recorder.start(1000);
  return {
    finished,
    stop: () => {
      if (recorder.state !== "inactive") recorder.stop();
    },
  };
}

export async function uploadRecording(
  recording: Blob,
  folder: string
): Promise<string> {
  const extension =
    formats.find((item) => item.type.startsWith(recording.type))?.extension ??
    "mp4";
  const path = `${folder}/${crypto.randomUUID()}.${extension}`;
  const { error } = await createClient()
    .storage.from(RECORDINGS_BUCKET)
    .upload(path, recording, { contentType: recording.type });
  if (error) {
    throw new RecordingError("Không lưu được. Em kiểm tra mạng rồi bấm lưu lại nhé.");
  }
  return path;
}

export async function removeRecording(path: string) {
  await createClient().storage.from(RECORDINGS_BUCKET).remove([path]);
}
