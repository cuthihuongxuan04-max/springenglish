"use client";

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import YouTubePlayer, { type PlayerHandle } from "@/components/youtube-player";
import { videoUrl } from "@/lib/lesson-video";
import type { VideoSource } from "@/lib/speaking";

const TICK_MS = 30;

function FilePlayer({
  url,
  onTime,
  onReady,
  ref,
}: {
  url: string;
  onTime?: (seconds: number) => void;
  onReady?: () => void;
  ref: Ref<PlayerHandle>;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const [failed, setFailed] = useState(false);

  useImperativeHandle(ref, () => ({
    playRange(start, end, onEnd) {
      const player = video.current;
      if (!player) return;
      clearInterval(timer.current);
      player.currentTime = start;
      player.play().catch(() => {
        // Học sinh bấm dừng ngay lúc vừa phát
      });
      timer.current = setInterval(() => {
        if (player.seeking || (player.currentTime < end && !player.ended))
          return;
        clearInterval(timer.current);
        player.pause();
        onEnd?.();
      }, TICK_MS);
    },
    stop() {
      clearInterval(timer.current);
      video.current?.pause();
    },
    getTime: () => video.current?.currentTime ?? 0,
    setRate(rate) {
      if (video.current) video.current.playbackRate = rate;
    },
  }));

  useEffect(() => () => clearInterval(timer.current), []);

  return (
    <div>
      <video
        ref={video}
        src={url}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={onReady}
        onTimeUpdate={(event) => onTime?.(event.currentTarget.currentTime)}
        onError={() => setFailed(true)}
        className="aspect-video w-full rounded-2xl bg-black/80"
      />
      {failed && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          Không phát được video, hãy tải lại trang.
        </p>
      )}
    </div>
  );
}

function StoredPlayer({
  path,
  ...props
}: {
  path: string;
  onTime?: (seconds: number) => void;
  onReady?: () => void;
  ref: Ref<PlayerHandle>;
}) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let closed = false;
    videoUrl(path).then(
      (value) => !closed && setUrl(value),
      (problem: Error) => !closed && setError(problem.message),
    );
    return () => {
      closed = true;
    };
  }, [path]);

  if (url) return <FilePlayer url={url} {...props} />;
  return error ? (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  ) : (
    <div className="aspect-video w-full rounded-2xl bg-black/80" />
  );
}

// Một trình phát chung cho link YouTube, video đã tải lên và video vừa chọn từ máy
export default function LessonVideo({
  source,
  ...props
}: {
  source: VideoSource;
  onTime?: (seconds: number) => void;
  onReady?: () => void;
  ref: Ref<PlayerHandle>;
}) {
  if ("youTubeId" in source) {
    return (
      <YouTubePlayer
        key={source.youTubeId}
        videoId={source.youTubeId}
        {...props}
      />
    );
  }
  return "path" in source ? (
    <StoredPlayer key={source.path} path={source.path} {...props} />
  ) : (
    <FilePlayer key={source.url} url={source.url} {...props} />
  );
}
