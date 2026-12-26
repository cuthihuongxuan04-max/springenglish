import Link from "next/link";
import { RankingAside } from "@/components/class-ranking";
import PageShell from "@/components/page-shell";
import { requireStudentClass } from "@/lib/auth";
import { isUnfinished, type HomeworkState } from "@/lib/homework";

type LessonRow = { sentences: unknown[]; recordings: { sentence: number }[] };
type AssignmentRow = { submissions: { homework_state: HomeworkState }[] };

function workLeft(doneList: boolean[] | undefined) {
  if (!doneList) return "Bấm để xem bài";
  if (doneList.length === 0) return "Chưa có bài";
  const left = doneList.filter((done) => !done).length;
  return left > 0 ? `Còn ${left} bài chưa xong` : "Đã làm hết bài";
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
  const [{ data: lessons }, { data: assignments }] = await Promise.all([
    supabase
      .from("lessons")
      .select("sentences, recordings(sentence)")
      .eq("class_id", studentClass.id)
      .overrideTypes<LessonRow[], { merge: false }>(),
    supabase
      .from("assignments")
      .select("submissions(homework_state)")
      .eq("class_id", studentClass.id)
      .overrideTypes<AssignmentRow[], { merge: false }>(),
  ]);

  const items = [
    {
      label: "Luyện nói",
      href: "/student/speaking",
      note: workLeft(
        lessons?.map((item) => item.recordings.length >= item.sentences.length),
      ),
    },
    {
      label: "Bài tập",
      href: "/student/homework",
      note: workLeft(
        assignments?.map(
          ({ submissions: [submission] }) =>
            Boolean(submission) && !isUnfinished(submission),
        ),
      ),
    },
    {
      label: "Từ vựng",
      href: "/student/vocabulary",
      note: "Thẻ từ và sổ từ",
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
      <Link
        href="/student"
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về danh sách lớp
      </Link>
    </PageShell>
  );
}
