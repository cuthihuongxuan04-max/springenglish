import Link from "next/link";
import ActionForm from "@/components/action-form";
import Field, { inputClass } from "@/components/field";
import GradeSelect from "@/components/grade-select";
import PageShell from "@/components/page-shell";
import SingleFieldForm from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { createClass, joinAsAssistant } from "./actions";

export default async function TeacherPage() {
  const { supabase, role, displayName } = await requireArea("teacher");

  const { data: classes, error } = await supabase
    .from("classes")
    .select("id, name, code, class_members(count)")
    .order("created_at", { ascending: false });

  return (
    <PageShell role={role} title="Lớp của tôi" subtitle={displayName}>
      {role === "teacher" ? (
        <ActionForm action={createClass} buttonLabel="Tạo lớp" resetOnSuccess>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Field label="Tạo lớp mới">
              <input
                name="className"
                required
                maxLength={100}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
            <GradeSelect />
          </div>
        </ActionForm>
      ) : (
        <SingleFieldForm
          action={joinAsAssistant}
          name="assistantCode"
          label="Vào lớp bằng mã trợ giảng giáo viên gửi"
          buttonLabel="Vào lớp"
          maxLength={20}
          inputClassName="uppercase"
        />
      )}

      <div className="mt-6 flex flex-col gap-3">
        {error && (
          <p className="text-sm text-red-600">
            Không tải được danh sách lớp, vui lòng tải lại trang.
          </p>
        )}
        {classes?.length === 0 && (
          <p className="text-sm text-foreground/70">
            {role === "teacher"
              ? "Bạn chưa có lớp nào. Nhập tên lớp ở trên để tạo lớp đầu tiên."
              : "Bạn chưa có lớp nào. Hãy xin mã trợ giảng từ giáo viên."}
          </p>
        )}
        {classes?.map((item) => (
          <Link
            key={item.id}
            href={`/teacher/classes/${item.id}`}
            className="flex items-center justify-between gap-4 rounded-2xl border border-accent-dark/20 px-4 py-3 hover:bg-accent-dark/5"
          >
            <span className="min-w-0">
              <span className="block break-words font-medium">{item.name}</span>
              <span className="text-sm text-foreground/70">
                {item.class_members[0]?.count ?? 0} học sinh
              </span>
            </span>
            <span className="shrink-0 rounded-lg bg-background px-3 py-1 text-accent-dark">
              {item.code}
            </span>
          </Link>
        ))}
      </div>
    </PageShell>
  );
}
