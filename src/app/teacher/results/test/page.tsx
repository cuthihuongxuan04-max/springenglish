import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import Field, { inputClass } from "@/components/field";
import MiniTestScores from "@/components/mini-test-scores";
import PageShell from "@/components/page-shell";
import { requireArea } from "@/lib/auth";
import { todayInVietnam } from "@/lib/dates";
import { loadClassData } from "@/lib/progress";
import { saveMiniTest } from "../actions";

type Member = {
  student_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

export default async function MiniTestPage({
  searchParams,
}: PageProps<"/teacher/results/test">) {
  const params = await searchParams;
  const { supabase, role } = await requireArea("teacher");
  const classId = String(params.class ?? "");

  const [{ data: classRow }, { data: members }, data] = await Promise.all([
    supabase.from("classes").select("name").eq("id", classId).maybeSingle(),
    supabase
      .from("class_members")
      .select("student_id, profiles(full_name, email)")
      .eq("class_id", classId)
      .order("joined_at")
      .overrideTypes<Member[], { merge: false }>(),
    loadClassData(supabase, classId),
  ]);
  const test = data?.tests.find((item) => item.id === params.id);
  if (!classRow || !members || !data || (params.id && !test)) {
    notFound();
  }

  return (
    <PageShell
      role={role}
      title={test ? `Sửa điểm: ${test.title}` : "Nhập điểm mini test"}
      subtitle={classRow.name}
      back={`/teacher/results?class=${classId}`}
    >
      <ActionForm
        action={saveMiniTest}
        buttonLabel="Lưu điểm"
        resetOnSuccess={!test}
      >
        <input type="hidden" name="classId" value={classId} />
        {test && <input type="hidden" name="testId" value={test.id} />}
        <div className="flex flex-col gap-4 sm:flex-row">
          <Field label="Tên bài">
            <input
              name="title"
              required
              maxLength={200}
              autoComplete="off"
              defaultValue={test?.title}
              className={inputClass}
            />
          </Field>
          <Field label="Ngày kiểm tra">
            <input
              type="date"
              name="heldOn"
              required
              max={todayInVietnam()}
              defaultValue={test?.held_on ?? todayInVietnam()}
              className={inputClass}
            />
          </Field>
        </div>
        <MiniTestScores
          rows={members.map((member) => ({
            id: member.student_id,
            name: member.profiles?.full_name ?? member.profiles?.email,
            scores: test?.mini_test_scores.find(
              (item) => item.student_id === member.student_id,
            ),
          }))}
        />
      </ActionForm>

      <Link
        href={`/teacher/results?class=${classId}`}
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về trang kết quả
      </Link>
    </PageShell>
  );
}
