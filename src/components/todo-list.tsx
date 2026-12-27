import Link from "next/link";
import DueDate from "@/components/due-date";
import { statusColor, type TodoItem } from "@/lib/todo";

// Trên điện thoại các nút của lớp nằm ngay dưới khung này nên chỉ hiện vài bài
const SHOWN = { overdue: 2, upcoming: 3 };

const paths = {
  homework: "/student/homework",
  speaking: "/student/speaking",
  vocab: "/student/vocabulary",
};

function TodoLinks({ items }: { items: TodoItem[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={`${paths[item.kind]}/${item.id}`}
            className="flex flex-col gap-x-4 rounded-2xl border border-accent-dark/20 px-4 py-3 text-sm hover:bg-accent-dark/5 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="min-w-0">
              <span className="block break-words text-base font-medium">
                {item.title}
              </span>
              <span className="block text-foreground/70">{item.label}</span>
              {item.dueAt && <DueDate dueAt={item.dueAt} />}
            </span>
            <span
              className={`sm:max-w-[45%] sm:text-right ${statusColor(true, item.overdue)}`}
            >
              {item.status}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Khung "Cần làm" ở đầu trang lớp của học sinh
export default function TodoList({
  overdue,
  upcoming,
}: {
  overdue: TodoItem[];
  upcoming: TodoItem[];
}) {
  const shown = [
    ...overdue.slice(0, SHOWN.overdue),
    ...upcoming.slice(0, SHOWN.upcoming),
  ];
  const rest = [
    ...upcoming.slice(SHOWN.upcoming),
    ...overdue.slice(SHOWN.overdue),
  ];
  return (
    <section aria-labelledby="todo" className="mb-6 flex flex-col gap-2">
      <h2 id="todo" className="font-semibold text-accent-dark">
        {shown.length > 0
          ? `Cần làm (${shown.length + rest.length})`
          : "Em đã làm hết bài rồi"}
      </h2>
      {shown.length > 0 && <TodoLinks items={shown} />}
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1 text-sm font-medium text-accent-dark">
            Xem thêm {rest.length} bài
          </summary>
          <div className="mt-2">
            <TodoLinks items={rest} />
          </div>
        </details>
      )}
    </section>
  );
}
