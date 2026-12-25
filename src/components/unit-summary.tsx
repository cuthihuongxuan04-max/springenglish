import { sortByScores } from "@/lib/rank";
import type { UnitBank } from "@/lib/unit-bank";
import { formatDuration, formatUnitScore, type UnitSummary } from "@/lib/units";

const average = (value: number | null) =>
  value === null ? "–" : formatUnitScore(value);

export function UnitStats({ summary }: { summary: UnitSummary }) {
  const items = [
    { label: "Điểm trung bình", value: average(summary.average) },
    { label: "Đã làm", value: `${summary.done}/${summary.total} bài` },
    {
      label: "Nộp muộn",
      value: `${summary.late.length} lần`,
      bad: summary.late.length > 0,
    },
    {
      label: "Quá hạn chưa làm",
      value: `${summary.missing.length} bài`,
      bad: summary.missing.length > 0,
    },
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {items.map(({ label, value, bad }) => (
          <div key={label} className="rounded-xl bg-background px-3 py-2">
            <dt className="text-xs text-foreground/70">{label}</dt>
            <dd
              className={`font-bold ${bad ? "text-red-600" : "text-accent-dark"}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {summary.late.length + summary.missing.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-accent-dark">
            Xem bài muộn hạn
          </summary>
          <ul className="mt-2 flex flex-col gap-1 break-words">
            {summary.missing.map((name, index) => (
              <li key={`missing-${index}`}>
                <span className="text-red-600">Chưa làm:</span> {name}
              </li>
            ))}
            {summary.late.map((name, index) => (
              <li key={`late-${index}`}>
                <span className="font-medium">Nộp muộn:</span> {name}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export type SummaryStudent = {
  id: string;
  name: string | null | undefined;
  summary: UnitSummary;
};

// Tổng hợp của cả lớp cho giáo viên
export default function UnitClassSummary({
  bank,
  students,
}: {
  bank: UnitBank;
  students: SummaryStudent[];
}) {
  if (students.length === 0 || bank.exercises.length === 0) {
    return (
      <p className="text-sm text-foreground/70">
        {students.length === 0
          ? "Lớp này chưa có học sinh nào."
          : "Lớp này chưa có bài nào."}
      </p>
    );
  }
  // Bằng điểm thì em làm nhiều bài hơn, rồi em làm nhanh hơn xếp trên
  const ranked = sortByScores(students, ({ summary }) => [
    summary.average,
    summary.done,
    -summary.seconds,
  ]);
  const scored = students.flatMap(({ summary }) => summary.average ?? []);
  const sum = (count: (summary: UnitSummary) => number) =>
    students.reduce((total, { summary }) => total + count(summary), 0);

  return (
    <>
      <p className="mb-4 rounded-2xl bg-background px-4 py-3 text-sm">
        Cả lớp: điểm trung bình{" "}
        <b className="text-accent-dark">
          {average(
            scored.length > 0
              ? scored.reduce((total, value) => total + value, 0) /
                  scored.length
              : null,
          )}
        </b>
        , nộp muộn <b>{sum((item) => item.late.length)} lần</b>, quá hạn chưa
        làm <b>{sum((item) => item.missing.length)} lượt bài</b>.
      </p>
      <ul className="flex flex-col gap-3">
        {ranked.map(({ id, name, summary }) => (
          <li
            key={id}
            className="rounded-2xl border border-accent-dark/20 px-4 py-3"
          >
            <p className="mb-2 flex flex-wrap justify-between gap-x-4 break-words">
              <span className="font-medium">{name}</span>
              {summary.done > 0 && (
                <span className="text-sm text-foreground/70">
                  Thời gian làm bài {formatDuration(summary.seconds)}
                </span>
              )}
            </p>
            <UnitStats summary={summary} />
          </li>
        ))}
      </ul>
    </>
  );
}
