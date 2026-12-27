"use client";

import { useEffect } from "react";
import ProblemPage, { problemButton } from "@/components/problem-page";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ProblemPage
      title="Trang chưa mở được"
      note="Có thể mạng đang yếu. Bạn đợi một chút rồi bấm Thử lại nhé."
    >
      <button
        type="button"
        onClick={() => retry()}
        className="rounded-full bg-accent-dark px-6 py-3 text-sm font-medium text-white"
      >
        Thử lại
      </button>
      {/* Tải lại hẳn trang, vì trang hiện tại đang lỗi */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className={problemButton}>
        Về trang chủ
      </a>
    </ProblemPage>
  );
}
