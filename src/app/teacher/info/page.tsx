import { redirect } from "next/navigation";
import ActionForm from "@/components/action-form";
import ClassNav from "@/components/class-nav";
import ConfirmButton from "@/components/confirm-button";
import Field, { inputClass } from "@/components/field";
import GradeSelect from "@/components/grade-select";
import PageShell from "@/components/page-shell";
import { requireTeacherClass } from "@/lib/auth";
import {
  deleteClass,
  removeAssistant,
  renameClass,
  setClassGrade,
} from "../actions";

type Assistant = {
  assistant_id: string;
  profiles: { full_name: string | null; email: string | null } | null;
};

export default async function ClassInfoPage({
  searchParams,
}: PageProps<"/teacher/info">) {
  const { supabase, role, classRow } = await requireTeacherClass(
    (await searchParams).class,
  );
  if (role !== "teacher") {
    redirect(`/teacher/classes/${classRow.id}`);
  }

  const [
    { data: assistantCode },
    { data: assistants, error: assistantsError },
  ] = await Promise.all([
    supabase
      .from("class_assistant_codes")
      .select("code")
      .eq("class_id", classRow.id)
      .maybeSingle(),
    supabase
      .from("class_assistants")
      .select("assistant_id, profiles(full_name, email)")
      .eq("class_id", classRow.id)
      .order("joined_at")
      .overrideTypes<Assistant[], { merge: false }>(),
  ]);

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
        current="/teacher/info"
      />
      <section>
        <h2 className="mb-2 font-medium">Trợ giảng</h2>
        <p className="mb-3 text-sm text-foreground/70">
          Mã trợ giảng (chỉ gửi riêng cho trợ giảng, không gửi vào nhóm lớp):{" "}
          <span className="mt-1 inline-block rounded-lg bg-background px-3 py-1 text-base text-accent-dark">
            {assistantCode?.code}
          </span>
        </p>
        {assistantsError && (
          <p className="text-sm text-red-600">
            Không tải được danh sách trợ giảng, vui lòng tải lại trang.
          </p>
        )}
        {assistants?.length === 0 && (
          <p className="text-sm text-foreground/70">Chưa có trợ giảng nào.</p>
        )}
        <ul className="flex flex-col divide-y divide-accent-dark/10">
          {assistants?.map((assistant) => (
            <li
              key={assistant.assistant_id}
              className="flex flex-wrap items-start justify-between gap-4 py-3 text-sm"
            >
              <span className="min-w-0 break-words">
                <span className="block font-medium">
                  {assistant.profiles?.full_name}
                </span>
                <span className="text-foreground/70">
                  {assistant.profiles?.email}
                </span>
              </span>
              <ActionForm
                action={removeAssistant}
                buttonLabel="Xóa khỏi lớp"
                quiet
                confirmMessage="Xóa trợ giảng này khỏi lớp? Mã trợ giảng của lớp cũng sẽ đổi."
              >
                <input type="hidden" name="classId" value={classRow.id} />
                <input
                  type="hidden"
                  name="assistantId"
                  value={assistant.assistant_id}
                />
              </ActionForm>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 flex flex-col gap-6">
        <ActionForm action={renameClass} buttonLabel="Đổi tên lớp" quiet>
          <input type="hidden" name="classId" value={classRow.id} />
          <Field label="Tên lớp">
            <input
              key={classRow.name}
              name="className"
              defaultValue={classRow.name}
              required
              maxLength={100}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </ActionForm>
        <ActionForm action={setClassGrade} buttonLabel="Đổi loại lớp" quiet>
          <input type="hidden" name="classId" value={classRow.id} />
          <GradeSelect key={classRow.grade} grade={classRow.grade} />
        </ActionForm>
      </section>

      <section className="mt-8 border-t border-accent-dark/10 pt-6">
        <h2 className="mb-1 font-medium">Xóa lớp</h2>
        <p className="mb-3 text-sm text-foreground/70">
          Dùng khi lớp giải tán hoặc tạo nhầm. Lớp chuyển vào mục Lớp đã xóa,
          bạn khôi phục lại được.
        </p>
        <ConfirmButton
          action={deleteClass.bind(null, classRow.id)}
          label="Xóa lớp"
          message={`Xóa lớp "${classRow.name}"?\n\nHọc sinh và trợ giảng sẽ không vào được lớp này nữa. Bài, điểm, điểm danh và học phí vẫn được giữ trong mục Lớp đã xóa.`}
          danger
          href="/teacher"
        />
      </section>
    </PageShell>
  );
}
