import PageShell from "@/components/page-shell";
import ResultsView from "@/components/results-view";
import SpeakingSummary from "@/components/speaking-summary";
import { requireStudentClass, studentClassPath } from "@/lib/auth";
import { loadClassData, studentProgress } from "@/lib/progress";

export default async function StudentResultsPage({
  searchParams,
}: PageProps<"/student/results">) {
  const { supabase, userId, displayName, studentClass } =
    await requireStudentClass((await searchParams).class, "lessons");
  const data = await loadClassData(supabase, studentClass.id);

  return (
    <PageShell
      role="student"
      title="Kết quả"
      back={studentClassPath(studentClass)}
      subtitle={studentClass.name}
      studentClass={studentClass}
    >
      {data ? (
        <>
          <ResultsView
            progress={studentProgress(data, userId, displayName)}
            homeworkPath="/student/homework"
          />
          <SpeakingSummary
            supabase={supabase}
            classId={studentClass.id}
            studentId={userId}
            viewer="student"
          />
        </>
      ) : (
        <p className="text-sm text-red-600">
          Không tải được kết quả, em tải lại trang nhé.
        </p>
      )}
    </PageShell>
  );
}
