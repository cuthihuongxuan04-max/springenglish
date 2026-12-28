import type { ReactNode } from "react";

const SHOWN = 10;

// Danh sách bài: hiện mấy bài đầu, còn lại gập vào "Xem thêm"
export default function FoldedList({ children }: { children: ReactNode[] }) {
  const rest = children.slice(SHOWN);
  return (
    <>
      {children.slice(0, SHOWN)}
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1 text-sm font-medium text-accent-dark">
            Xem thêm {rest.length} bài
          </summary>
          <div className="mt-2 flex flex-col gap-3">{rest}</div>
        </details>
      )}
    </>
  );
}
