"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { finishScriptPractice } from "@/app/student/homework/actions";

// Lời giải phải nằm trên màn hình chừng này thì mới tính là đã xem, lướt nhanh qua thì không
const READ_MS = 1000;

// Bài nghe dưới 70%: em xem hết lời giải từng câu thì bài mới được tính là hoàn thành
export default function SolutionProgress({
  assignmentId,
  total,
  storageKey,
  children,
}: {
  assignmentId: string;
  total: number;
  storageKey: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const finished = seen.size >= total;

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem(storageKey) ?? "[]",
      );
      if (Array.isArray(saved)) {
        // Máy chủ không đọc được phần đã lưu nên phải điền sau khi trang đã mở
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSeen(new Set(saved.map(String)));
      }
    } catch {
      // Trình duyệt không cho lưu thì em xem lại từ đầu
    }

    const timers = new Map<Element, number>();
    // Dấu nằm ở cuối mỗi lời giải, thấy dấu là đã kéo tới hết lời giải đó
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        window.clearTimeout(timers.get(target));
        if (!isIntersecting) continue;
        const read = () => {
          observer.unobserve(target);
          setSeen((old) => {
            const next = new Set(old).add(
              target.getAttribute("data-solution") ?? "",
            );
            try {
              localStorage.setItem(storageKey, JSON.stringify([...next]));
            } catch {
              // Không lưu được thì vẫn đếm trong lần mở này
            }
            return next;
          });
        };
        timers.set(target, window.setTimeout(read, READ_MS));
      }
    });
    root.current
      ?.querySelectorAll("[data-solution]")
      .forEach((mark) => observer.observe(mark));
    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [storageKey]);

  useEffect(() => {
    if (!finished) return;
    finishScriptPractice(assignmentId)
      .then((result) => setFailed(Boolean(result.error)))
      .catch(() => setFailed(true));
  }, [finished, assignmentId, attempt]);

  return (
    <div ref={root}>
      {children}
      <div
        role="status"
        className="sticky bottom-3 z-10 mt-4 rounded-2xl bg-accent-dark px-4 py-3 text-center text-sm font-medium text-white shadow-lg"
      >
        {failed ? (
          <>
            Chưa lưu được.{" "}
            <button
              type="button"
              onClick={() => setAttempt(attempt + 1)}
              className="underline"
            >
              Thử lại
            </button>
          </>
        ) : finished ? (
          "Em đã xem hết lời giải, đang lưu..."
        ) : (
          `Đã xem ${seen.size}/${total} lời giải. Xem hết thì bài mới được tính là hoàn thành.`
        )}
      </div>
    </div>
  );
}
