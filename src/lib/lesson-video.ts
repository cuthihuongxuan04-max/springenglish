import { VIDEOS_BUCKET } from "@/lib/speaking";
import { createClient } from "@/lib/supabase/client";

// Mức tối đa mỗi file của Supabase miễn phí. Video nặng hơn được nén trên máy trước.
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const WEEK_SECONDS = 7 * 24 * 60 * 60;
// Link còn hạn ít hơn mức này thì xin link mới, để không hết hạn giữa buổi học
const MIN_LEFT_MS = 6 * 60 * 60 * 1000;
const videoTypes: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
};

export class VideoError extends Error {}

function extensionOf(file: File) {
  return file.name.split(".").pop()?.toLowerCase() ?? "";
}

function canPlay(url: string) {
  return new Promise<boolean>((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    // videoWidth = 0 là chỉ nghe được tiếng, thường do video quay bằng iPhone (HEVC)
    video.onloadedmetadata = () => resolve(video.videoWidth > 0);
    video.onerror = () => resolve(false);
    video.src = url;
  });
}

export async function checkVideo(file: File, url: string) {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new VideoError(
      `Video nặng ${Math.ceil(file.size / 1024 / 1024)} MB, tối đa là 200 MB. Hãy cắt ngắn hoặc xuất lại ở 480p.`,
    );
  }
  if (!(await canPlay(url))) {
    throw new VideoError(
      "Trình duyệt không phát được video này. Hãy xuất lại dạng MP4 (H.264).",
    );
  }
}

// Video .mov của máy Mac, iPhone mà trình duyệt mở được thì nén sang MP4 luôn
export function needsCompressing(file: File) {
  return file.size > MAX_UPLOAD_BYTES || !videoTypes[extensionOf(file)];
}

export async function uploadVideo(file: File, classId: string) {
  const extension = extensionOf(file);
  const path = `${classId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await createClient()
    .storage.from(VIDEOS_BUCKET)
    .upload(path, file, {
      contentType: videoTypes[extension],
      cacheControl: String(WEEK_SECONDS),
    });
  if (error) {
    throw new VideoError(
      "Không tải được video lên. Kiểm tra mạng rồi thử lại.",
    );
  }
  return path;
}

export async function removeVideo(path: string) {
  await createClient().storage.from(VIDEOS_BUCKET).remove([path]);
}

// Giữ lại link cũ khi còn hạn: link không đổi thì trình duyệt không tải lại video,
// đỡ tốn lượt tải miễn phí hằng tháng
export async function videoUrl(path: string): Promise<string> {
  const key = `video:${path}`;
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null");
    if (stored?.expiresAt - Date.now() > MIN_LEFT_MS) return stored.url;
  } catch {
    // Trình duyệt chặn bộ nhớ thì cứ xin link mới
  }
  const { data, error } = await createClient()
    .storage.from(VIDEOS_BUCKET)
    .createSignedUrl(path, WEEK_SECONDS);
  if (error) {
    throw new VideoError("Không mở được video, hãy tải lại trang.");
  }
  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        url: data.signedUrl,
        expiresAt: Date.now() + WEEK_SECONDS * 1000,
      }),
    );
  } catch {
    // Không lưu được cũng không sao
  }
  return data.signedUrl;
}
