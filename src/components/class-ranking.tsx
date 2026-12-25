import Link from "next/link";
import { formatMonth, shiftMonth, todayInVietnam } from "@/lib/dates";
import type { createClient } from "@/lib/supabase/server";
import { formatDuration } from "@/lib/units";

type Row = {
  place: number;
  full_name: string | null;
  // Lớp theo Unit là tổng điểm, lớp khác là điểm trung bình mini test
  points: number | null;
  is_me: boolean;
};
type UnitRow = Row & {
  class_names: string;
  seconds: number;
  exercises: number;
};
type HomeworkRow = Row & { submitted: number; total: number };

// note là dòng nhỏ dưới điểm, detail là dòng nhỏ dưới tên khi đủ chỗ
const boards = {
  units: {
    rpc: "unit_leaderboard",
    caption: null,
    describe: (row: Row) => {
      const { class_names, seconds, exercises } = row as UnitRow;
      return {
        note: formatDuration(seconds),
        detail: `${class_names}, ${exercises} bài`,
      };
    },
  },
  lessons: {
    rpc: "class_leaderboard",
    caption: "Điểm trung bình mini test",
    describe: (row: Row) => {
      const { submitted, total } = row as HomeworkRow;
      if (total === 0) return { note: "Chưa có BTVN", detail: "" };
      // Còn thiếu bài thì không làm tròn lên thành 100%
      const percent =
        submitted === total
          ? 100
          : Math.min(99, Math.round((submitted / total) * 100));
      return {
        note: `BTVN ${percent}%`,
        detail: `Đã nộp ${submitted}/${total} bài`,
      };
    },
  },
};

const medals: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

// p_months_ago của từng nút, null là từ trước đến nay
const periods: Record<string, { label: string; monthsAgo: number | null }> = {
  month: { label: "Tháng này", monthsAgo: 0 },
  last: { label: "Tháng trước", monthsAgo: 1 },
  all: { label: "Tất cả", monthsAgo: null },
};

// Lớp học theo Unit thì xếp chung mọi lớp cùng khối, lớp khác thì xếp trong lớp
export default async function ClassRanking({
  supabase,
  board,
  classId,
  path,
  period,
  narrow = false,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  board: keyof typeof boards;
  classId: string;
  path: string;
  // Giá trị "rank" trong địa chỉ trang, không có thì xem tháng này
  period: string | string[] | undefined;
  // Cột hẹp bên phải trang của học sinh
  narrow?: boolean;
}) {
  const selected =
    typeof period === "string" && Object.hasOwn(periods, period)
      ? period
      : "month";
  const { monthsAgo } = periods[selected];
  const { data, error } = await supabase.rpc(boards[board].rpc, {
    p_class_id: classId,
    p_months_ago: monthsAgo,
  });
  const rows = data as Row[] | null;

  return (
    <>
      <ul
        aria-label="Chọn thời gian xếp hạng"
        className="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-background p-1 text-center text-sm font-medium"
      >
        {Object.entries(periods).map(([value, { label }]) => (
          <li key={value}>
            <Link
              href={{ pathname: path, query: { class: classId, rank: value } }}
              scroll={false}
              aria-current={value === selected ? "true" : undefined}
              className={`flex h-full items-center justify-center rounded-xl px-1 py-2 ${
                value === selected
                  ? "bg-accent-dark text-white"
                  : "text-accent-dark hover:bg-accent/40"
              }`}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
      {monthsAgo !== null && (
        <p className="mb-1 text-center text-sm text-foreground/70">
          Tháng{" "}
          {formatMonth(shiftMonth(todayInVietnam().slice(0, 7), -monthsAgo))}
        </p>
      )}
      {boards[board].caption && (
        <p className="mb-3 text-center text-sm font-medium">
          {boards[board].caption}
        </p>
      )}
      {error && (
        <p className="text-sm text-red-600">
          Không tải được bảng xếp hạng, vui lòng tải lại trang.
        </p>
      )}
      {rows?.length === 0 && (
        <p className="text-sm text-foreground/70">
          Chưa có ai trong bảng xếp hạng.
        </p>
      )}
      <ol
        className={`flex flex-col gap-2 ${narrow ? "max-h-[75vh] overflow-y-auto" : ""}`}
      >
        {rows?.map((row, index) => {
          const { note, detail } = boards[board].describe(row);
          return (
            <li
              key={index}
              aria-current={row.is_me ? "true" : undefined}
              className={`flex items-center rounded-2xl border ${narrow ? "gap-2 px-2 py-2" : "gap-3 px-4 py-3"} ${
                row.is_me
                  ? "border-accent-dark bg-accent/30"
                  : "border-accent-dark/20"
              }`}
            >
              <span className="w-8 shrink-0 text-center text-lg font-bold text-accent-dark">
                {row.points !== null && medals[row.place] ? (
                  <span
                    role="img"
                    aria-label={`Hạng ${row.place}`}
                    className="text-2xl"
                  >
                    {medals[row.place]}
                  </span>
                ) : (
                  row.place
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">
                  {row.full_name ?? "Học sinh"}
                  {row.is_me && " (em)"}
                </span>
                {!narrow && detail && (
                  <span className="block break-words text-sm text-foreground/70">
                    {detail}
                  </span>
                )}
              </span>
              <span
                className={`shrink-0 text-right ${narrow ? "text-sm" : ""}`}
              >
                <span className="block font-bold text-accent-dark">
                  {row.points === null
                    ? "Chưa có điểm"
                    : `${Number(row.points).toLocaleString("vi-VN")} điểm`}
                </span>
                <span className="block text-sm tabular-nums text-foreground/70">
                  {note}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

// Khung bên phải trang lớp của học sinh
export function RankingAside(
  props: Omit<Parameters<typeof ClassRanking>[0], "narrow">,
) {
  return (
    <section aria-labelledby="ranking">
      <h2
        id="ranking"
        className="mb-4 text-center text-lg font-semibold text-accent-dark"
      >
        <span aria-hidden="true">🏆</span> Bảng xếp hạng
      </h2>
      <ClassRanking {...props} narrow />
    </section>
  );
}
