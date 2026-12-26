import ClassNav from "@/components/class-nav";
import PageShell from "@/components/page-shell";
import ClassRanking from "@/components/class-ranking";
import { requireTeacherClass } from "@/lib/auth";

export default async function TeacherRankingPage({
  searchParams,
}: PageProps<"/teacher/ranking">) {
  const params = await searchParams;
  const { supabase, role, classRow } = await requireTeacherClass(params.class);
  return (
    <PageShell
      role={role}
      title={classRow.name}
      back={`/teacher/classes/${classRow.id}`}
    >
      <ClassNav
        role={role}
        classId={classRow.id}
        grade={classRow.grade}
        current="/teacher/ranking"
      />
      <ClassRanking
        supabase={supabase}
        board={classRow.grade ? "units" : "lessons"}
        classId={classRow.id}
        path="/teacher/ranking"
        period={params.rank}
      />
    </PageShell>
  );
}
