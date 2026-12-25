"use client";

import { useEffect, useRef, useState } from "react";
import { splitSentences } from "@/app/teacher/lessons/actions";
import { videoUrl, VideoError } from "@/lib/lesson-video";
import type { VideoSource } from "@/lib/speaking";
import { cutAtSilence, type Sentence } from "@/lib/subtitles";
import { readLoudness, readVideoSubtitles } from "@/lib/video-frames";

const failed = "Có lỗi xảy ra, vui lòng thử lại.";

// Nhờ AI đọc phụ đề hiện sẵn trong video đã tải lên rồi tách thành từng câu
export default function AiSplit({
  source,
  enabled,
  replacing,
  onDone,
}: {
  source: Exclude<VideoSource, { youTubeId: string }>;
  enabled: boolean;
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
      !window.confirm("Thay toàn bộ các câu bên dưới bằng câu AI tách?")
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
        throw new VideoError("AI không thấy phụ đề tiếng Anh trong video này.");
      }
      setProgress("AI đang tách câu");
      const [{ error, sentences }, loudness] = await Promise.all([
        splitSentences(cues),
        readLoudness(file),
      ]);
      signal.throwIfAborted();
      if (!sentences) throw new VideoError(error ?? failed);
      onDone(loudness ? cutAtSilence(sentences, loudness) : sentences);
      setMessage({
        success: `AI đã tách ${sentences.length} câu. Bạn bấm Nghe từng câu bên dưới để kiểm tra nhé.`,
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
        {enabled
          ? "AI xem video, đọc phụ đề tiếng Anh rồi tự chia thành từng câu. Video tối đa 10 phút."
          : "Web chưa cài khóa AI nên nút này chưa dùng được."}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!enabled || progress !== undefined}
          onClick={start}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
        >
          Để AI tách câu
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
