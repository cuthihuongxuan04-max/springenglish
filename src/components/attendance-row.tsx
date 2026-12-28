"use client";

import { useRef } from "react";

export type AttendanceStatus = "present" | "excused" | "absent" | "none";

// shown phải viết đủ chữ để Tailwind nhận ra
const statuses: {
  value: AttendanceStatus;
  label: string;
  color: string;
  shown: string;
}[] = [
  {
    value: "present",
    label: "Có mặt",
    color: "text-accent-dark",
    shown: "group-has-[input[value=present]:checked]:inline",
  },
  {
    value: "excused",
    label: "Vắng có phép",
    color: "text-orange-700",
    shown: "group-has-[input[value=excused]:checked]:inline",
  },
  {
    value: "absent",
    label: "Vắng không phép",
    color: "text-red-600",
    shown: "group-has-[input[value=absent]:checked]:inline",
  },
  {
    value: "none",
    label: "Không tính",
    color: "text-foreground/70",
    shown: "group-has-[input[value=none]:checked]:inline",
  },
];

// Một học sinh trong buổi điểm danh. Bấm vào dòng mới hiện bốn lựa chọn.
export default function AttendanceRow({
  studentId,
  name,
  status,
}: {
  studentId: string;
  name: string;
  status: AttendanceStatus;
}) {
  const row = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={row} className="group border-b border-accent-dark/10">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3 hover:bg-accent-dark/5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 break-words font-medium">{name}</span>
        <span className="shrink-0 text-sm font-medium">
          {statuses.map(({ value, label, color, shown }) => (
            <span key={value} className={`hidden ${color} ${shown}`}>
              {label}
            </span>
          ))}
          <span
            aria-hidden="true"
            className="ml-2 inline-block text-foreground/50 group-open:rotate-180"
          >
            ▾
          </span>
        </span>
      </summary>
      <fieldset className="grid min-w-0 grid-cols-2 gap-2 pb-3 sm:grid-cols-4">
        <legend className="sr-only">Điểm danh {name}</legend>
        {statuses.map(({ value, label }) => (
          <label
            key={value}
            // Bấm chuột hoặc chạm thì chọn xong tự gập lại, dùng phím mũi tên thì không
            onClick={(event) => {
              if (event.detail === 0) return;
              setTimeout(() => {
                if (row.current) row.current.open = false;
              }, 150);
            }}
            className="cursor-pointer rounded-xl border border-accent-dark/20 px-2 py-2 text-center text-sm text-foreground/70 has-checked:border-accent-dark has-checked:bg-accent-dark/10 has-checked:font-medium has-checked:text-accent-dark has-focus-visible:outline-2 has-focus-visible:outline-accent-dark"
          >
            <input
              type="radio"
              name={`status-${studentId}`}
              value={value}
              defaultChecked={status === value}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </fieldset>
    </details>
  );
}
