"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { backupName, backupSheets, type Backup } from "@/lib/backup";
import { createClient } from "@/lib/supabase/client";
import { downloadExcel } from "@/lib/xlsx";

// Gói Supabase miễn phí không tự sao lưu, nên mỗi tuần web gửi một file vào email giáo viên
export default function BackupData({
  last,
  isAuto,
  isDue,
}: {
  // Lần gửi hoặc tải gần nhất, ví dụ "3 ngày trước"
  last: string | null;
  isAuto: boolean;
  isDue: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">(
    "idle",
  );

  async function start() {
    setState("busy");
    const supabase = createClient();
    try {
      const { data, error } = await supabase.rpc("my_backup");
      if (error) throw error;
      await downloadExcel(backupName(), backupSheets(data as Backup));
    } catch (error) {
      console.error("Không tải được bản sao lưu:", error);
      setState("failed");
      return;
    }
    setState("done");
    // Lỡ không ghi được ngày thì chỉ là lần sau web nhắc lại
    await supabase.rpc("mark_backed_up");
    router.refresh();
  }

  return (
    <div
      className={`rounded-2xl border px-4 py-3 text-sm ${
        isDue
          ? "mb-6 border-orange-300 bg-orange-50"
          : "mt-8 border-accent-dark/20"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={`font-medium ${isDue ? "text-orange-800" : ""}`}>
            {isDue ? "Đến lúc sao lưu dữ liệu" : "Sao lưu dữ liệu"}
          </p>
          <p className="text-foreground/70">
            {isAuto && "Web tự gửi file Excel vào email của bạn mỗi tuần. "}
            {last
              ? `Lần gần nhất: ${last}`
              : isAuto
                ? "Bản đầu tiên gửi vào sáng mai."
                : "Bạn chưa tải lần nào"}
          </p>
        </div>
        <button
          type="button"
          onClick={start}
          disabled={state === "busy"}
          className={`rounded-full px-5 py-3 font-medium disabled:opacity-60 ${
            isDue
              ? "bg-accent-dark text-white"
              : "border border-accent-dark/30 text-accent-dark"
          }`}
        >
          {state === "busy" ? "Đang tải..." : "Tải về ngay"}
        </button>
      </div>
      <p aria-live="polite" className="empty:hidden">
        {state === "done" && (
          <span className="text-accent-dark">
            Đã tải. Bạn cất file vào Google Drive cho chắc nhé.
          </span>
        )}
        {state === "failed" && (
          <span className="text-red-600">
            Chưa tải được, bạn kiểm tra mạng rồi thử lại nhé.
          </span>
        )}
      </p>
      <details className="mt-1 text-foreground/70">
        <summary className="cursor-pointer">Trong file có gì</summary>
        <p className="mt-1">
          Lớp, học sinh, điểm danh, học phí, bài tập kèm đáp án, bài làm, điểm,
          nhận xét, từ vựng, thông báo. Không có video, ảnh, audio và file Word.
        </p>
      </details>
    </div>
  );
}
