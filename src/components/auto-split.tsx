"use client";

import { useEffect, useRef, useState } from "react";
import { videoUrl, VideoError } from "@/lib/lesson-video";
import type { VideoSource } from "@/lib/speaking";
import {
  cutAtSilence,
  cutLongSentences,
  joinCues,
  type Sentence,
} from "@/lib/subtitles";
import { readLoudness, readVideoSubtitles } from "@/lib/video-frames";

const failed = "Có lỗi xảy ra, vui lòng thử lại.";

// Đọc phụ đề hiện sẵn trong video đã tải lên rồi tách thành từng câu, chạy ngay trên máy giáo viên
export default function AutoSplit({
  source,
  replacing,
  onDone,
}: {
  source: Exclude<VideoSource, { youTubeId: string }>;
  replacing: boolean;
  onDone: (sentences: Sentence[]) => void;
}) {
  const [progress, setProgress] = useState<string>();
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {},
  );
  const running = useRef<AbortController>(null);
  useEffect(() => () => running.current?.abort(), []);

  async function start() {
    if (
      replacing &&
      !window.confirm("Thay toàn bộ các câu bên dưới bằng câu máy tách?")
    ) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setMessage({});
    setProgress("Đang mở video");
    let opened: string | undefined;
    try {
      // Video trên kho phải tải về máy thì trình duyệt mới cho đọc hình
      const file = await fetch(
        "path" in source ? await videoUrl(source.path) : source.url,
        { signal },
      ).then((response) => {
        if (!response.ok) throw new VideoError("Không mở được video.");
        return response.blob();
      });
      opened = URL.createObjectURL(file);
      const cues = await readVideoSubtitles(opened, setProgress, signal);
      if (cues.length === 0) {
        throw new VideoError(
          "Web không thấy phụ đề tiếng Anh trong video này.",
        );
      }
      const sentences = cutLongSentences(joinCues(cues));
      const loudness = await readLoudness(file);
      signal.throwIfAborted();
      onDone(loudness ? cutAtSilence(sentences, loudness) : sentences);
      setMessage({
        success: `Đã tách ${sentences.length} câu. Máy có thể đọc sai vài chữ, bạn xem lại lời và bấm Nghe từng câu bên dưới nhé.`,
      });
    } catch (error) {
      if (signal.aborted) return;
      setMessage({
        error: error instanceof VideoError ? error.message : failed,
      });
    } finally {
      if (opened) URL.revokeObjectURL(opened);
      if (running.current === controller) setProgress(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-foreground/70">
        Máy đọc phụ đề tiếng Anh trên hình rồi tự chia thành từng câu, miễn phí.
        Video tối đa 10 phút, thường chờ ít hơn độ dài video.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={progress !== undefined}
          onClick={start}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
        >
          Tự tách câu
        </button>
        {progress !== undefined && (
          <button
            type="button"
            onClick={() => running.current?.abort()}
            className="py-1 text-sm font-medium text-accent-dark"
          >
            Dừng
          </button>
        )}
      </div>
      <p aria-live="polite" className="text-sm empty:hidden">
        {progress !== undefined && (
          <span className="font-medium text-accent-dark">
            {progress}, đừng đóng trang này...
          </span>
        )}
        {message.error && <span className="text-red-600">{message.error}</span>}
        {message.success && (
          <span className="text-accent-dark">{message.success}</span>
        )}
      </p>
    </div>
  );
}
