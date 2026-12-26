"use client";

import { useRef, useState, type ReactNode } from "react";

// Trang của một bài chia làm hai phần: nhận xét học sinh, và đề bài để xem hoặc sửa.
// Phần đang ẩn vẫn giữ nguyên chữ giáo viên gõ dở.
export default function WorkTabs({
  reviewLabel,
  reviewNote,
  review,
  task,
  openTask,
}: {
  reviewLabel: string;
  reviewNote: string;
  review: ReactNode;
  task: ReactNode;
  openTask: boolean;
}) {
  const [current, setCurrent] = useState(openTask ? "task" : "review");
  const panels = useRef<HTMLDivElement>(null);
  const tabs = [
    { id: "review", label: reviewLabel, note: reviewNote, content: review },
    { id: "task", label: "Đề bài", note: "Xem, sửa, xóa bài", content: task },
  ];

  function open(id: string) {
    // Video của phần vừa ẩn không được chạy tiếp
    panels.current
      ?.querySelectorAll<HTMLMediaElement>("video, audio")
      .forEach((media) => media.pause());
    setCurrent(id);
  }

  return (
    <>
      <div role="tablist" className="mb-6 grid grid-cols-2 gap-2">
        {tabs.map(({ id, label, note }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={id === current}
            aria-controls={`panel-${id}`}
            onClick={() => open(id)}
            className={`flex flex-col items-center justify-center rounded-2xl px-2 py-4 text-center font-medium ${
              id === current
                ? "bg-accent-dark text-white"
                : "bg-background text-accent-dark hover:bg-accent/40"
            }`}
          >
            {label}
            <span className="text-sm font-normal">{note}</span>
          </button>
        ))}
      </div>
      <div ref={panels}>
        {tabs.map(({ id, content }) => (
          <div
            key={id}
            role="tabpanel"
            id={`panel-${id}`}
            aria-labelledby={`tab-${id}`}
            hidden={id !== current}
          >
            {content}
          </div>
        ))}
      </div>
    </>
  );
}
