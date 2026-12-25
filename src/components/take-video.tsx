"use client";

import { useEffect, useRef } from "react";

const frame = "aspect-[4/3] w-full max-w-sm rounded-xl bg-black object-contain";

// Bài nói đã quay. Không tải trước, để danh sách nhiều bài đỡ tốn mạng.
export function TakeVideo({ src, label }: { src?: string; label: string }) {
  return (
    <video
      controls
      playsInline
      preload="none"
      src={src}
      aria-label={label}
      className={frame}
    />
  );
}

// Hình trực tiếp từ camera, lật ngang như soi gương
export function CameraPreview({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    video.current!.srcObject = stream;
  }, [stream]);
  return (
    <video
      ref={video}
      autoPlay
      muted
      playsInline
      aria-label="Hình từ camera của em"
      className={`${frame} -scale-x-100`}
    />
  );
}
