import { formatDateTime } from "@/lib/homework";

export default function DueDate({ dueAt }: { dueAt: string }) {
  return (
    <span className="block text-sm font-bold text-red-600">
      Hạn {formatDateTime(dueAt)}
    </span>
  );
}
