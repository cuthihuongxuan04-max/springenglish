import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import ResultsView from "@/components/results-view";
import SpeakingSummary from "@/components/speaking-summary";
import { requireArea } from "@/lib/auth";
import { loadClassData, studentProgress } from "@/lib/progress";
import { saveComment } from "../actions";

type Member = {
  profiles: { full_name: string | null; email: string | null } | null;
  classes: { name: string } | null;
};

export default async function StudentProgressPage({
  params,
  searchParams,
}: PageProps<"/teacher/results/[studentId]">) {
  const { studentId } = await params;
  const classId = String((await searchParams).class ?? "");
  const { supabase, role } = await requireArea("teacher");

  const [{ data: member }, data] = await Promise.all([
    supabase
      .from("class_members")
      .select("profiles(full_name, email), classes(name)")
      .eq("class_id", classId)
      .eq("student_id", studentId)
      .maybeSingle()
      .overrideTypes<Member, { merge: false }>(),
    loadClassData(supabase, classId),
  ]);
  if (!member || !data) {
    notFound();
  }

  return (
    <PageShell
      role={role}
      title={member.profiles?.full_name ?? member.profiles?.email ?? ""}
      subtitle={member.classes?.name}
      back={`/teacher/results?class=${classId}`}
    >
      <ResultsView
        progress={studentProgress(data, studentId, member.profiles?.full_name)}
        homeworkPath="/teacher/homework"
        renderCommentEditor={(report) => (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-accent-dark">
              Sửa nhận xét
            </summary>
            <div className="mt-3">
              <ActionForm
                key={report.editedComment ?? "auto"}
                action={saveComment}
                buttonLabel="Lưu nhận xét"
              >
                <input type="hidden" name="classId" value={classId} />
                <input type="hidden" name="studentId" value={studentId} />
                <input type="hidden" name="period" value={report.period} />
                <input
                  type="hidden"
                  name="autoComment"
                  value={report.autoComment}
                />
                <Field label="Nhận xét gửi học sinh (xóa trống để dùng lại nhận xét tự động)">
                  <textarea
                    name="comment"
                    rows={14}
                    maxLength={5000}
                    defaultValue={report.editedComment ?? report.autoComment}
                    className={inputClass}
                  />
                </Field>
              </ActionForm>
            </div>
          </details>
        )}
      />

      <SpeakingSummary
        supabase={supabase}
        classId={classId}
        studentId={studentId}
        viewer="teacher"
      />

      <Link
        href={`/teacher/results?class=${classId}`}
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về danh sách học sinh
      </Link>
    </PageShell>
  );
}
