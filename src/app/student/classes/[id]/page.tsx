import Link from "next/link";
import { RankingAside } from "@/components/class-ranking";
import PageShell from "@/components/page-shell";
import TodoList from "@/components/todo-list";
import { requireStudentClass } from "@/lib/auth";
import {
  homeworkLeft,
  speakingLeft,
  todoItems,
  type HomeworkRow,
  type SpeakingRow,
  vocabLeft,
} from "@/lib/todo";
import type { ClassVocabSet, VocabProgress } from "@/lib/vocab";

function workLeft(rows: unknown[] | null, left: number) {
  if (!rows) return "Bấm để xem bài";
  if (rows.length === 0) return "Chưa có bài";
  return left > 0 ? `Còn ${left} bài` : "Đã làm hết bài";
}

export default async function StudentClassPage({
  params,
  searchParams,
}: PageProps<"/student/classes/[id]">) {
  const { rank } = await searchParams;
  const { supabase, displayName, studentClass } = await requireStudentClass(
    (await params).id,
    "lessons",
  );
  const [
    { data: lessons },
    { data: assignments },
    { data: sets },
    { data: progress },
  ] = await Promise.all([
    supabase
      .from("lessons")
      .select(
        "id, title, due_at, video_id, video_path, sentences, recordings(sentence, saved_at), speaking_comments(sentence, comment, rating, redo_due_at, updated_at)",
      )
      .eq("class_id", studentClass.id)
      .overrideTypes<SpeakingRow[], { merge: false }>(),
    supabase
      .from("assignments")
      .select(
        "id, title, skill, due_at, submissions(submitted_at, score, graded_at, returned_at, homework_state)",
      )
      .eq("class_id", studentClass.id)
      .overrideTypes<HomeworkRow[], { merge: false }>(),
    supabase
      .from("vocab_sets")
      .select("id, title, word_count, due_at")
      .eq("class_id", studentClass.id)
      .not("due_at", "is", null)
      .overrideTypes<ClassVocabSet[], { merge: false }>(),
    supabase.rpc("vocab_progress", { p_class_id: studentClass.id }),
  ]);
  const words = vocabLeft(sets ?? [], (progress ?? []) as VocabProgress[]);

  const items = [
    {
      label: "Luyện nói",
      href: "/student/speaking",
      note: workLeft(lessons, (lessons ?? []).filter(speakingLeft).length),
    },
    {
      label: "Bài tập",
      href: "/student/homework",
      note: workLeft(
        assignments,
        (assignments ?? []).filter((item) => homeworkLeft(item.submissions))
          .length,
      ),
    },
    {
      label: "Từ vựng",
      href: "/student/vocabulary",
      note:
        words.length > 0 ? `Còn ${words.length} bộ có hạn` : "Thẻ từ và sổ từ",
    },
    {
      label: "Tài liệu",
      href: "/student/documents",
      note: "File và link học",
    },
    {
      label: "Kết quả",
      href: "/student/results",
      note: "Điểm và nhận xét",
    },
    {
      label: "Thông báo",
      href: "/student/news",
      note: "Tin của lớp",
    },
  ];

  return (
    <PageShell
      role="student"
      title={studentClass.name}
      back="/student"
      subtitle={displayName}
      aside={
        <RankingAside
          supabase={supabase}
          board="lessons"
          classId={studentClass.id}
          path={`/student/classes/${studentClass.id}`}
          period={rank}
        />
      }
    >
      {lessons && assignments ? (
        lessons.length + assignments.length + words.length > 0 && (
          <TodoList {...todoItems(assignments, lessons, words)} />
        )
      ) : (
        <p className="mb-6 text-sm text-red-600">
          Không tải được các bài cần làm, em tải lại trang nhé.
        </p>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map(({ label, href, note }) => (
          <li key={href}>
            <Link
              href={`${href}?class=${studentClass.id}`}
              className="flex h-full flex-col items-center justify-center gap-1 rounded-2xl bg-background px-3 py-6 text-center text-lg font-medium text-accent-dark hover:bg-accent/40"
            >
              {label}
              <span className="text-sm font-normal">{note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </PageShell>
  );
}
