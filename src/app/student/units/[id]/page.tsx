import Link from "next/link";
import { notFound } from "next/navigation";
import PageShell from "@/components/page-shell";
import UnitPractice from "@/components/unit-practice";
import { requireStudentClass } from "@/lib/auth";
import { kinds, type Kind, type UnitQuestion } from "@/lib/units";

type ExerciseDetail = {
  id: string;
  unit: number | null;
  topic_id: string | null;
  kind: Kind;
  title: string;
  intro: string;
  questions: UnitQuestion[];
  choices: string[];
  due_at: string;
  unit_topics: { name: string } | null;
};

export default async function StudentUnitExercisePage({
  params,
  searchParams,
}: PageProps<"/student/units/[id]">) {
  const { id } = await params;
  const { supabase, studentClass } = await requireStudentClass(
    (await searchParams).class,
    "units",
  );
  const { data: exercise } = await supabase
    .from("unit_exercises")
    .select(
      "id, unit, topic_id, kind, title, intro, questions, choices, due_at, unit_topics(name)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<ExerciseDetail, { merge: false }>();
  if (!exercise) {
    notFound();
  }
  const { label, part } = kinds[exercise.kind];

  return (
    <PageShell
      role="student"
      title={`${label}: ${exercise.title}`}
      subtitle={
        exercise.unit ? `Unit ${exercise.unit}` : exercise.unit_topics?.name
      }
      dueAt={exercise.due_at}
      studentClass={studentClass}
    >
      <UnitPractice exercise={exercise} />
      <Link
        href={{
          pathname: "/student/units",
          query: {
            class: studentClass.id,
            ...(exercise.unit
              ? { unit: exercise.unit, part }
              : { topic: exercise.topic_id }),
          },
        }}
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về danh sách bài
      </Link>
    </PageShell>
  );
}
