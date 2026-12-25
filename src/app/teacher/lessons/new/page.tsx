import Link from "next/link";
import LessonEditor from "@/components/lesson-editor";
import PageShell from "@/components/page-shell";
import QuestionEditor from "@/components/question-editor";
import { requireTeacherClass } from "@/lib/auth";

export default async function NewLessonPage({
  searchParams,
}: PageProps<"/teacher/lessons/new">) {
  const params = await searchParams;
  const { role, classRow } = await requireTeacherClass(params.class, "lessons");
  const isQuestions = params.type === "questions";

  return (
    <PageShell
      role={role}
      title={isQuestions ? "Thêm bài Speaking IELTS" : "Thêm bài Shadowing"}
      subtitle={classRow.name}
      back={`/teacher/lessons?class=${classRow.id}`}
    >
      {isQuestions ? (
        <QuestionEditor classId={classRow.id} />
      ) : (
        <LessonEditor classId={classRow.id} />
      )}
      <Link
        href={`/teacher/lessons?class=${classRow.id}`}
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về danh sách bài luyện nói
      </Link>
    </PageShell>
  );
}
