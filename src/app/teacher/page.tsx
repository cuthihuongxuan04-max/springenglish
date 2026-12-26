import Link from "next/link";
import ActionForm from "@/components/action-form";
import ConfirmButton from "@/components/confirm-button";
import Field, { inputClass } from "@/components/field";
import GradeSelect from "@/components/grade-select";
import PageShell from "@/components/page-shell";
import SingleFieldForm from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { formatDateTime } from "@/lib/homework";
import {
  createClass,
  joinAsAssistant,
  purgeClass,
  restoreClass,
} from "./actions";

type DeletedClass = {
  id: string;
  name: string;
  deleted_at: string;
  students: number;
};

export default async function TeacherPage() {
  const { supabase, role, displayName } = await requireArea("teacher");

  const [{ data: classes, error }, { data: deletedData, error: deletedError }] =
    await Promise.all([
      supabase
        .from("classes")
        .select("id, name, code, class_members(count)")
        .order("created_at", { ascending: false }),
      supabase.rpc("deleted_classes"),
    ]);
  const deleted = deletedData as DeletedClass[] | null;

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

      {deletedError && role === "teacher" && (
        <p className="mt-8 text-sm text-red-600">
          Không tải được mục Lớp đã xóa, vui lòng tải lại trang.
        </p>
      )}
      {deleted && deleted.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer text-sm font-medium text-foreground/70">
            Lớp đã xóa ({deleted.length})
          </summary>
          <ul className="mt-3 flex flex-col divide-y divide-accent-dark/10">
            {deleted.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-medium">{item.name}</span>
                  <span className="block text-sm text-foreground/70">
                    {item.students} học sinh
                  </span>
                  <span className="block text-sm text-foreground/70">
                    Xóa lúc {formatDateTime(item.deleted_at)}
                  </span>
                </span>
                <span className="flex flex-wrap items-start gap-2">
                  <ConfirmButton
                    action={restoreClass.bind(null, item.id)}
                    label="Khôi phục"
                  />
                  <ConfirmButton
                    action={purgeClass.bind(null, item.id)}
                    label="Xóa hẳn"
                    message={`Xóa hẳn lớp "${item.name}"?\n\nMất hết bài, video, điểm, điểm danh và học phí của ${item.students} học sinh trong lớp này. Không khôi phục lại được.`}
                    danger
                  />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </PageShell>
  );
}
