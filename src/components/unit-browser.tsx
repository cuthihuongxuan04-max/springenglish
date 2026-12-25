import Link from "next/link";
import type { ReactNode } from "react";
import ChoiceButtons from "@/components/choice-buttons";
import DueDate from "@/components/due-date";
import type { UnitExerciseRow } from "@/lib/unit-bank";
import {
  kindList,
  kinds,
  parsePart,
  parseUnit,
  partLabels,
  UNITS,
  type Kind,
  type UnitTopic,
} from "@/lib/units";

// Chọn Unit hoặc chuyên đề, rồi chọn phần, rồi mới thấy bài. Dùng chung cho
// giáo viên và học sinh.
export default function UnitBrowser({
  path,
  classId,
  params,
  topics,
  exercises,
  describe,
  addLinks = false,
  dueTool,
  topicTools,
  addTopic,
  summary,
}: {
  path: "/student/units" | "/teacher/units";
  classId: string;
  params: Record<string, string | string[] | undefined>;
  topics: UnitTopic[];
  exercises: UnitExerciseRow[];
  describe: (exercise: UnitExerciseRow) => string;
  addLinks?: boolean;
  dueTool?: (place: { unit?: string; topic?: string }) => ReactNode;
  topicTools?: (topic: UnitTopic, isEmpty: boolean) => ReactNode;
  addTopic?: ReactNode;
  summary?: ReactNode;
}) {
  const unit = parseUnit(params.unit);
  const topic = topics.find((item) => item.id === params.topic);
  const part = parsePart(params.part);
  const link = (query: Record<string, string>) => ({
    pathname: path,
    query: { class: classId, ...query },
  });

  if (!unit && !topic) {
    const tile = (
      key: string,
      label: string,
      query: Record<string, string>,
      count: number,
    ) => (
      <li key={key}>
        <Link
          href={link(query)}
          className="flex h-full flex-col items-center justify-center rounded-2xl bg-background px-2 py-4 text-center font-medium text-accent-dark hover:bg-accent/40"
        >
          <span className="max-w-full break-words">{label}</span>
          <span className="text-sm font-normal">{count} bài</span>
        </Link>
      </li>
    );
    return (
      <>
        {summary && <div className="mb-6">{summary}</div>}
        <ul aria-label="Unit" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {UNITS.map((number) =>
            tile(
              String(number),
              `Unit ${number}`,
              { unit: String(number) },
              exercises.filter((item) => item.unit === number).length,
            ),
          )}
        </ul>
        <h2 className="mb-3 mt-8 font-medium">Chuyên đề</h2>
        {topics.length === 0 ? (
          <p className="text-sm text-foreground/70">Chưa có chuyên đề nào.</p>
        ) : (
          <ul aria-label="Chuyên đề" className="grid gap-2 sm:grid-cols-2">
            {topics.map((item) =>
              tile(
                item.id,
                item.name,
                { topic: item.id },
                exercises.filter((row) => row.topic_id === item.id).length,
              ),
            )}
          </ul>
        )}
        {addTopic}
      </>
    );
  }

  const place: Record<string, string> = unit
    ? { unit: String(unit) }
    : { topic: topic!.id };
  const inPlace = exercises.filter((item) =>
    unit ? item.unit === unit : item.topic_id === topic!.id,
  );
  // Chuyên đề không chia phần, hiện luôn các dạng bài đang có
  const shown: Kind[] = kindList.filter((kind) =>
    unit
      ? kinds[kind].part === part
      : inPlace.some((item) => item.kind === kind),
  );

  return (
    <div className="flex flex-col gap-3">
      <Link
        href={link({})}
        className="self-start text-sm font-medium text-accent-dark"
      >
        ← Tất cả Unit và chuyên đề
      </Link>
      <h2 className="break-words text-lg font-semibold text-accent-dark">
        {unit ? `Unit ${unit}` : topic!.name}
      </h2>
      {unit && (
        <ChoiceButtons
          options={partLabels}
          param="part"
          path={path}
          classId={classId}
          query={place}
          selected={part}
          counts={Object.fromEntries(
            Object.keys(partLabels).map((key) => [
              key,
              inPlace.filter((item) => kinds[item.kind].part === key).length,
            ]),
          )}
        />
      )}
      {inPlace.length > 0 && dueTool?.(place)}
      {!unit && shown.length === 0 && (
        <p className="text-sm text-foreground/70">Chuyên đề này chưa có bài.</p>
      )}
      {shown.map((kind) => {
        const items = inPlace.filter((item) => item.kind === kind);
        return (
          <section key={kind} className="mt-2 flex flex-col gap-2">
            <h3 className="font-medium">{kinds[kind].label}</h3>
            {items.length === 0 && (
              <p className="text-sm text-foreground/70">Chưa có bài.</p>
            )}
            {items.map((item) => (
              <Link
                key={item.id}
                href={{
                  pathname: `${path}/${item.id}`,
                  query: { class: classId },
                }}
                className="rounded-2xl border border-accent-dark/20 px-4 py-3 hover:bg-accent-dark/5"
              >
                <span className="block break-words font-medium">
                  {item.title}
                </span>
                <span className="block text-sm text-foreground/70">
                  {item.question_count} câu
                </span>
                <DueDate dueAt={item.due_at} />
                <span className="text-sm text-accent-dark">
                  {describe(item)}
                </span>
              </Link>
            ))}
            {addLinks && unit && (
              <AddLink kind={kind} classId={classId} place={place} />
            )}
          </section>
        );
      })}
      {addLinks && topic && (
        <section className="mt-4">
          <h3 className="mb-2 font-medium">Thêm bài vào chuyên đề</h3>
          <div className="flex flex-wrap gap-2">
            {kindList.map((kind) => (
              <AddLink
                key={kind}
                kind={kind}
                classId={classId}
                place={place}
                label={kinds[kind].label}
              />
            ))}
          </div>
        </section>
      )}
      {topic && topicTools?.(topic, inPlace.length === 0)}
    </div>
  );
}

function AddLink({
  kind,
  classId,
  place,
  label = "Thêm bài",
}: {
  kind: Kind;
  classId: string;
  place: Record<string, string>;
  label?: string;
}) {
  return (
    <Link
      href={{
        pathname: "/teacher/units/new",
        query: { class: classId, ...place, kind },
      }}
      aria-label={`Thêm bài ${kinds[kind].label}`}
      className="self-start rounded-full border border-accent-dark/30 px-4 py-2 text-sm font-medium text-accent-dark hover:bg-accent-dark/5"
    >
      + {label}
    </Link>
  );
}
