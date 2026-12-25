"use client";

import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

// Bài đọc bên trái rộng hơn và đứng yên, câu hỏi bên phải cuộn theo trang.
// Điện thoại không đủ chỗ nên có hai nút để chuyển qua lại.
export default function PassageSplit({
  passage,
  label = "Bài đọc",
  children,
}: {
  passage: ReactNode;
  label?: string;
  children: ReactNode;
}) {
  const [showing, setShowing] = useState<"passage" | "questions">("passage");
  const root = useRef<HTMLDivElement>(null);
  const places = useRef<{ passage?: number; questions?: number }>({});

  function show(next: "passage" | "questions") {
    if (next === showing || !root.current) return;
    // Quay lại thì về đúng chỗ đang đọc dở
    places.current[showing] = scrollY;
    const top = root.current.getBoundingClientRect().top + scrollY;
    // Đổi xong chiều cao trang rồi mới cuộn được đúng chỗ
    flushSync(() => setShowing(next));
    scrollTo({ top: places.current[next] ?? top, behavior: "instant" });
  }

  return (
    <div
      ref={root}
      className="md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-6"
    >
      <div className="sticky top-(--audio-height,0px) z-10 -mx-2 mb-3 flex gap-2 rounded-b-2xl bg-card p-2 text-sm md:hidden">
        {(["passage", "questions"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={showing === value}
            onClick={() => show(value)}
            className={`flex-1 rounded-full px-4 py-2 font-medium ${
              showing === value
                ? "bg-accent-dark text-white"
                : "bg-background text-accent-dark"
            }`}
          >
            {value === "passage" ? label : "Câu hỏi"}
          </button>
        ))}
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label={label}
        className={`min-w-0 md:sticky md:top-[calc(var(--audio-height,0px)+1rem)] md:max-h-[calc(100dvh-var(--audio-height,0px)-2rem)] md:self-start md:overflow-y-auto md:rounded-2xl md:border md:border-accent-dark/20 md:px-5 md:py-4 ${
          showing === "passage" ? "" : "max-md:hidden"
        }`}
      >
        {passage}
      </div>
      <div
        className={`min-w-0 ${showing === "questions" ? "" : "max-md:hidden"}`}
      >
        {children}
      </div>
    </div>
  );
}
