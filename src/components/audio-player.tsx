"use client";

import { useEffect, useRef, useState } from "react";

const speeds = [0.5, 0.75, 1, 1.25, 1.5];

// Audio bài nghe, dính trên đầu trang để vừa nghe vừa làm
export default function AudioPlayer({
  tracks,
}: {
  tracks: { name: string; url: string }[];
}) {
  const [track, setTrack] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);

  // Đổi bài thì trình duyệt tự về tốc độ thường, nên đặt lại
  useEffect(() => {
    if (!audio.current) return;
    audio.current.defaultPlaybackRate = speed;
    audio.current.playbackRate = speed;
  }, [speed, track]);

  function back() {
    if (audio.current) {
      audio.current.currentTime = Math.max(0, audio.current.currentTime - 5);
    }
  }

  const button = "rounded-full px-2 py-1.5 font-medium sm:px-3";
  return (
    <div className="sticky top-0 z-20 -mx-2 mt-4 flex flex-col gap-2 rounded-b-2xl bg-card p-2 text-sm">
      {tracks.length > 1 && (
        <select
          aria-label="Chọn audio"
          value={track}
          onChange={(event) => {
            setFailed(false);
            setTrack(Number(event.target.value));
          }}
          className="min-w-0 rounded-xl border border-accent-dark/20 bg-card px-3 py-1.5"
        >
          {tracks.map(({ name }, index) => (
            <option key={index} value={index}>
              {name}
            </option>
          ))}
        </select>
      )}
      <audio
        ref={audio}
        controls
        preload="metadata"
        src={tracks[track].url}
        aria-label={tracks[track].name}
        onError={() => setFailed(true)}
        // Trang có nhiều bài nghe thì chỉ một audio chạy
        onPlay={(event) => {
          for (const other of document.querySelectorAll("audio")) {
            if (other !== event.currentTarget) other.pause();
          }
        }}
        className="h-10 w-full"
      />
      <div
        role="group"
        aria-label="Tốc độ nghe"
        className="flex flex-wrap items-center gap-1"
      >
        {speeds.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={speed === value}
            onClick={() => setSpeed(value)}
            className={`${button} ${
              speed === value
                ? "bg-accent-dark text-white"
                : "bg-background text-accent-dark"
            }`}
          >
            {value.toLocaleString("vi-VN")}x
          </button>
        ))}
        <button
          type="button"
          onClick={back}
          aria-label="Lùi 5 giây"
          className={`${button} bg-background text-accent-dark`}
        >
          Lùi 5s
        </button>
      </div>
      {failed && (
        <p role="alert" className="text-red-600">
          Không mở được audio, em tải lại trang nhé.
        </p>
      )}
    </div>
  );
}
