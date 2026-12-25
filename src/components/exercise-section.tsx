import type { CSSProperties, ReactNode } from "react";
import AudioPlayer from "@/components/audio-player";
import type { Exercise } from "@/lib/worksheet";

export type Track = { name: string; url: string };
export type PlayableExercise = Exercise & { track?: Track };

// Một bài nghe hoặc bài đọc trong đề có nhiều bài. Audio của bài nào dính trên đầu bài đó.
export default function ExerciseSection({
  exercise: { title, track },
  children,
}: {
  exercise: PlayableExercise;
  children: ReactNode;
}) {
  if (!title) return children;
  return (
    <section
      style={{ "--audio-height": track ? "7rem" : "0px" } as CSSProperties}
      className="border-t border-accent-dark/20 pt-4 not-first:mt-6 first:border-t-0 first:pt-0"
    >
      <h3 className="text-lg font-bold text-accent-dark">{title}</h3>
      {track && <AudioPlayer tracks={[track]} />}
      <div className="mt-3">{children}</div>
    </section>
  );
}
