"use client";

import { useState } from "react";
import DueDate from "@/components/due-date";
import { nextRedoDue, type Feedback } from "@/lib/speaking";

// Nhận xét từng câu. Câu nào vừa quay lại thì hết phải quay lại.
export function useFeedback(initial: Record<number, Feedback>) {
  const [feedback, setFeedback] = useState(initial);
  const redo = Object.entries(feedback)
    .filter(([, item]) => item.redo)
    .map(([place]) => Number(place));

  function markRetaken(place: number) {
    setFeedback((before) =>
      before[place]
        ? {
            ...before,
            [place]: { ...before[place], redo: false, retaken: true },
          }
        : before,
    );
  }
  return { feedback, redo, redoDue: nextRedoDue(feedback), markRetaken };
}

export default function RedoList({
  places,
  dueAt,
  word,
}: {
  places: number[];
  dueAt: string | null;
  word: string;
}) {
  return places.length > 0 ? (
    <div>
      <p className="font-bold text-red-600">
        Em cần quay lại:{" "}
        {places.map((place) => `${word} ${place + 1}`).join(", ")}
      </p>
      {dueAt && <DueDate label="Hạn quay lại" dueAt={dueAt} />}
    </div>
  ) : null;
}
