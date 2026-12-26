import ClassDocuments from "@/components/class-documents";
import PageShell from "@/components/page-shell";
import { requireStudentClass, studentClassPath } from "@/lib/auth";

export default async function StudentDocumentsPage({
  searchParams,
}: PageProps<"/student/documents">) {
  const { supabase, studentClass } = await requireStudentClass(
    (await searchParams).class,
  );

  return (
    <PageShell
      role="student"
      title="Tài liệu"
      back={studentClassPath(studentClass)}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      <ClassDocuments supabase={supabase} classId={studentClass.id} />
    </PageShell>
  );
}
