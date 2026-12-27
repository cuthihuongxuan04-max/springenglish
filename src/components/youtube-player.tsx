"use client";

import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";

type Player = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  unloadModule(name: string): void;
  destroy(): void;
};
type YouTubeApi = {
  Player: new (target: HTMLElement, options: object) => Player;
};
declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const PLAYING = 1;
const TICK_MS = 50;

let apiPromise: Promise<YouTubeApi> | undefined;
function loadApi() {
  apiPromise ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      apiPromise = undefined;
      reject(new Error("YouTube API"));
    };
    document.head.append(script);
  });
  return apiPromise;
}

function errorMessage(code: number) {
  if (code === 101 || code === 150) {
    return "Chủ video không cho phát trên web khác. Cần chọn video khác, hoặc tự đăng video lên YouTube ở chế độ Không công khai.";
  }
  if (code === 100 || code === 2) {
    return "Không tìm thấy video. Có thể video đã bị xóa hoặc đang để Riêng tư.";
  }
  return "Không phát được video, hãy tải lại trang.";
}

export type PlayerHandle = {
  // Phát một đoạn rồi dừng; onEnd chỉ được gọi khi phát hết đoạn
  playRange(start: number, end: number, onEnd?: () => void): void;
  stop(): void;
  getTime(): number;
  setRate(rate: number): void;
  // Chỉ trình phát YouTube có, dùng khi đã ẩn nút của YouTube
  toggle?(): void;
  back?(seconds: number): void;
};

type Range = {
  start: number;
  end: number;
  onEnd?: () => void;
  // Đã vào đúng đoạn chưa: ngay sau khi tua, YouTube còn báo thời gian cũ một lúc
  entered: boolean;
  playedMs: number;
};

// Khi đổi video phải đổi cả `key` để tạo trình phát mới
export default function YouTubePlayer({
  videoId,
  onTime,
  onReady,
  bare = false,
  ref,
}: {
  videoId: string;
  onTime?: (seconds: number) => void;
  onReady?: () => void;
  // Ẩn nút và phụ đề của YouTube, dùng khi phụ đề làm lộ đáp án
  bare?: boolean;
  ref: Ref<PlayerHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<Player>(null);
  const range = useRef<Range>(null);
  const [error, setError] = useState<string>();
  const reportTime = useEffectEvent((seconds: number) => onTime?.(seconds));
  const reportReady = useEffectEvent(() => onReady?.());

  useImperativeHandle(
    ref,
    () => ({
      playRange(start, end, onEnd) {
        if (!player.current) return;
        range.current = { start, end, onEnd, entered: false, playedMs: 0 };
        player.current.seekTo(start, true);
        player.current.playVideo();
      },
      stop() {
        range.current = null;
        player.current?.pauseVideo();
      },
      getTime: () => player.current?.getCurrentTime() ?? 0,
      setRate: (rate) => player.current?.setPlaybackRate(rate),
      toggle() {
        range.current = null;
        if (player.current?.getPlayerState() === PLAYING) {
          player.current.pauseVideo();
        } else player.current?.playVideo();
      },
      back(seconds) {
        const current = player.current;
        if (!current) return;
        range.current = null;
        current.seekTo(Math.max(0, current.getCurrentTime() - seconds), true);
        current.playVideo();
      },
    }),
    [],
  );

  useEffect(() => {
    const box = container.current!;
    const target = document.createElement("div");
    box.append(target);
    let closed = false;
    let created: Player | undefined;

    loadApi()
      .then((api) => {
        if (closed) return;
        created = new api.Player(target, {
          host: "https://www.youtube-nocookie.com",
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            playsinline: 1,
            rel: 0,
            origin: location.origin,
            ...(bare && { controls: 0, disablekb: 1, fs: 0 }),
          },
          events: {
            // Phụ đề tự bật theo cài đặt của từng máy, và chỉ tắt được khi đã tải xong
            onApiChange: () => bare && created?.unloadModule("captions"),
            onStateChange: () => bare && created?.unloadModule("captions"),
            onReady: () => {
              player.current = created!;
              reportReady();
            },
            onError: (event: { data: number }) =>
              setError(errorMessage(event.data)),
          },
        });
      })
      .catch(() => {
        if (!closed)
          setError("Không mở được YouTube. Kiểm tra mạng rồi tải lại trang.");
      });

    let reported = 0;
    let reportedAt = performance.now();
    let tickedAt = reportedAt;
    let sent = -1;
    const timer = setInterval(() => {
      const current = player.current;
      if (!current) return;
      const now = performance.now();
      const elapsed = now - tickedAt;
      tickedAt = now;
      const playing = current.getPlayerState() === PLAYING;
      const rate = current.getPlaybackRate() || 1;
      const raw = current.getCurrentTime() || 0;
      if (raw !== reported || !playing) {
        reported = raw;
        reportedAt = now;
      }
      // YouTube chỉ báo thời gian vài lần mỗi giây nên phải tự ước lượng ở giữa
      const time =
        raw + (Math.min(now - reportedAt, 500) / 1000) * (playing ? rate : 0);
      if (Math.abs(time - sent) > 0.1) {
        sent = time;
        reportTime(time);
      }

      const active = range.current;
      if (!active || !playing) return;
      active.playedMs += elapsed;
      if (time >= active.start - 0.7 && time < active.end)
        active.entered = true;
      const overdue =
        active.playedMs > ((active.end - active.start) / rate + 3) * 1000;
      if ((active.entered && time >= active.end) || overdue) {
        range.current = null;
        current.pauseVideo();
        active.onEnd?.();
      }
    }, TICK_MS);

    return () => {
      closed = true;
      clearInterval(timer);
      range.current = null;
      player.current = null;
      created?.destroy();
      box.replaceChildren();
    };
  }, [videoId, bare]);

  return (
    <div>
      <div
        ref={container}
        className="aspect-video w-full overflow-hidden rounded-2xl bg-black/80"
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
