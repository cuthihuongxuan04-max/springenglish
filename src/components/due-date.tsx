import { formatDateTime } from "@/lib/homework";

export default function DueDate({
  dueAt,
  label = "Hạn",
}: {
  dueAt: string;
  label?: string;
}) {
  return (
    <span className="block text-sm font-bold text-red-600">
      {label} {formatDateTime(dueAt)}
    </span>
  );
}
