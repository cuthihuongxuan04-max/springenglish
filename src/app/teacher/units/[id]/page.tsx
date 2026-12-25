import { notFound } from "next/navigation";
import ClassTabs from "@/components/class-tabs";
import PageShell from "@/components/page-shell";
import UnitHardQuestions from "@/components/unit-hard-questions";
import UnitEditor from "@/components/unit-editor";
import { requireArea } from "@/lib/auth";
import { sortByScores } from "@/lib/rank";
import {
  describeResult,
  formatExercise,
  kinds,
  type Kind,
  type UnitKey,
  type UnitQuestion,
  type UnitResult,
  unitListPath,
} from "@/lib/units";

type ExerciseDetail = {
  id: string;
  teacher_id: string;
  grade: number;
  unit: number | null;
  topic_id: string | null;
  kind: Kind;
  title: string;
  intro: string;
  questions: UnitQuestion[];
  due_at: string;
  unit_topics: { name: string } | null;
  unit_exercise_keys: { answers: UnitKey[] } | null;
  unit_results: UnitResult[];
};

type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

export default async function TeacherUnitExercisePage({
  params,
  searchParams,
}: PageProps<"/teacher/units/[id]">) {
  const [{ id }, { class: classParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  const { supabase, role } = await requireArea("teacher");
  const { data: exercise } = await supabase
    .from("unit_exercises")
    .select(
      "id, teacher_id, grade, unit, topic_id, kind, title, intro, questions, due_at, unit_topics(name), unit_exercise_keys(answers), unit_results(student_id, attempts, first_score, first_seconds, first_at, best_score)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<ExerciseDetail, { merge: false }>();
  const { data: classes } = await supabase
    .from("classes")
    .select("id, name, grade, teacher_id")
    .not("grade", "is", null)
    .order("created_at", { ascending: false });
  const sameGrade = classes?.filter(
    (item) =>
      item.teacher_id === exercise?.teacher_id &&
      item.grade === exercise?.grade,
  );
  const selected =
    sameGrade?.find((item) => item.id === classParam) ?? sameGrade?.[0];
  if (!exercise || !selected) {
    notFound();
  }

  const { data: members } = await supabase
    .from("class_members")
    .select("student_id, profiles(full_name, email)")
    .eq("class_id", selected.id)
    .order("joined_at")
    .overrideTypes<Member[], { merge: false }>();
  // Điểm lần đầu cao xếp trước, bằng điểm thì em làm nhanh hơn xếp trên
  const ranked = sortByScores(
    (members ?? []).map((member) => ({
      member,
      result: exercise.unit_results.find(
        (item) => item.student_id === member.student_id,
      ),
    })),
    ({ result }) => [result?.first_score, result && -result.first_seconds],
  );
  const saved = formatExercise(
    exercise.kind,
    exercise.intro,
    exercise.questions,
    exercise.unit_exercise_keys?.answers ?? [],
  );

  return (
    <PageShell
      role={role}
      title={`${kinds[exercise.kind].label}: ${exercise.title}`}
      back={unitListPath(selected.id, {
        unit: exercise.unit,
        topicId: exercise.topic_id,
        kind: exercise.kind,
      })}
      subtitle={
        exercise.unit ? `Unit ${exercise.unit}` : exercise.unit_topics?.name
      }
      dueAt={exercise.due_at}
    >
      <section className="mb-8">
        <h2 className="mb-3 font-medium">Kết quả của học sinh</h2>
        {sameGrade!.length > 1 && (
          <ClassTabs
            classes={sameGrade!}
            selectedId={selected.id}
            path={`/teacher/units/${id}`}
            query={{}}
          />
        )}
        {members?.length === 0 && (
          <p className="text-sm text-foreground/70">Lớp chưa có học sinh.</p>
        )}
        <ul className="flex flex-col gap-2">
          {ranked.map(({ member, result }) => (
            <li
              key={member.student_id}
              className="rounded-2xl border border-accent-dark/20 px-4 py-3"
            >
              <span className="block break-words font-medium">
                {member.profiles?.full_name ?? member.profiles?.email}
              </span>
              <span
                className={`text-sm ${result ? "text-accent-dark" : "text-foreground/70"}`}
              >
                {describeResult(exercise.due_at, result)}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="mb-8">
        <h2 className="mb-3 font-medium">Câu cả lớp hay sai</h2>
        <UnitHardQuestions
          supabase={supabase}
          classId={selected.id}
          exerciseId={exercise.id}
        />
      </section>
      <h2 id="sua" className="mb-3 scroll-mt-4 font-medium">
        Sửa bài
      </h2>
      <UnitEditor
        key={exercise.id}
        id={exercise.id}
        classId={selected.id}
        unit={exercise.unit}
        topicId={exercise.topic_id}
        kind={exercise.kind}
        title={exercise.title}
        text={saved.text}
        answerKey={saved.key}
        explain={saved.explain}
        dueAt={exercise.due_at}
      />
    </PageShell>
  );
}
