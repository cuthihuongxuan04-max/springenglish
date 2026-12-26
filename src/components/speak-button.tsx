"use client";

import { speak } from "@/lib/speak";

export default function SpeakButton({ word }: { word: string }) {
  return (
    <button
      type="button"
      aria-label={`Nghe từ ${word}`}
      title="Nghe"
      onClick={() => speak(word)}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-accent-dark hover:bg-accent/40"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 10v4h3l5 4V6L7 10H4Z" fill="currentColor" />
        <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
      </svg>
    </button>
  );
}
