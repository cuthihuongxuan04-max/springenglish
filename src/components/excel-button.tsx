"use client";

import { useState } from "react";
import { downloadExcel, type ExcelSheet } from "@/lib/xlsx";

// Tải bảng đang xem về máy. Các dòng do trang soạn sẵn.
export default function ExcelButton({
  fileName,
  sheets,
}: {
  fileName: string;
  sheets: ExcelSheet[];
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex flex-col items-start gap-1 text-sm">
      <button
        type="button"
        onClick={() =>
          downloadExcel(fileName, sheets).then(
            () => setFailed(false),
            () => setFailed(true),
          )
        }
        className="rounded-full border border-accent-dark/30 px-4 py-2 font-medium text-accent-dark hover:bg-accent-dark/5"
      >
        Tải Excel
      </button>
      {failed && (
        <span role="alert" className="text-red-600">
          Chưa tải được, bạn thử lại nhé.
        </span>
      )}
    </div>
  );
}
