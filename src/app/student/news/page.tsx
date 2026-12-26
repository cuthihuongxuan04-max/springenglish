import ClassNews from "@/components/class-news";
import PageShell from "@/components/page-shell";
import { requireStudentClass, studentClassPath } from "@/lib/auth";

export default async function StudentNewsPage({
  searchParams,
}: PageProps<"/student/news">) {
  const { supabase, studentClass } = await requireStudentClass(
    (await searchParams).class,
  );

  return (
    <PageShell
      role="student"
      title="Thông báo"
      back={studentClassPath(studentClass)}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      <ClassNews supabase={supabase} classId={studentClass.id} />
    </PageShell>
  );
}
