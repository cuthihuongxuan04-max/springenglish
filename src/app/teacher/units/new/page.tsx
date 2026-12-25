import { notFound } from "next/navigation";
import PageShell from "@/components/page-shell";
import UnitEditor from "@/components/unit-editor";
import { requireArea } from "@/lib/auth";
import { loadUnitBank } from "@/lib/unit-bank";
import { isKind, kinds, parseUnit, unitListPath } from "@/lib/units";

export default async function NewUnitExercisePage({
  searchParams,
}: PageProps<"/teacher/units/new">) {
  const params = await searchParams;
  const { supabase, role } = await requireArea("teacher");
  const { data: classRow } = await supabase
    .from("classes")
    .select("id, name, grade, teacher_id")
    .eq("id", String(params.class))
    .maybeSingle();
  const bank = classRow && (await loadUnitBank(supabase, classRow));
  const { kind } = params;
  const unit = parseUnit(params.unit);
  const topic = bank?.topics.find((item) => item.id === params.topic);
  if (!bank || !isKind(kind) || (!unit && !topic)) {
    notFound();
  }
  const existing = bank.exercises.filter(
    (item) =>
      item.kind === kind &&
      (unit ? item.unit === unit : item.topic_id === topic!.id),
  ).length;

  return (
    <PageShell
      role={role}
      title={`Thêm bài: ${kinds[kind].label}`}
      back={unitListPath(classRow.id, { unit, topicId: topic?.id, kind })}
      subtitle={unit ? `Unit ${unit}` : topic!.name}
    >
      <UnitEditor
        id={null}
        classId={classRow.id}
        unit={unit ?? null}
        topicId={unit ? null : topic!.id}
        kind={kind}
        title={`Bài ${existing + 1}`}
        text=""
        answerKey=""
        explain=""
        dueAt={null}
      />
    </PageShell>
  );
}
