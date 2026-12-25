import ActionForm from "@/components/action-form";
import ClassNav from "@/components/class-nav";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import UnitBrowser from "@/components/unit-browser";
import { requireTeacherClass } from "@/lib/auth";
import { loadUnitBank } from "@/lib/unit-bank";
import { createUnitTopic, deleteUnitTopic } from "./actions";

export default async function TeacherUnitsPage({
  searchParams,
}: PageProps<"/teacher/units">) {
  const params = await searchParams;
  const { supabase, role, classRow } = await requireTeacherClass(
    params.class,
    "units",
  );

  const [bank, { data: members }] = await Promise.all([
    loadUnitBank(supabase, classRow),
    supabase
      .from("class_members")
      .select("student_id")
      .eq("class_id", classRow.id),
  ]);
  const students = new Set(members?.map((item) => item.student_id));

  return (
    <PageShell role={role} title={classRow.name}>
      <ClassNav
        classId={classRow.id}
        grade={classRow.grade}
        current="/teacher/units"
      />
      {bank ? (
        <UnitBrowser
          path="/teacher/units"
          classId={classRow.id}
          params={params}
          {...bank}
          describe={(item) =>
            `${
              item.unit_results.filter((row) => students.has(row.student_id))
                .length
            }/${students.size} học sinh đã làm. Bấm để xem`
          }
          addLinks
          topicTools={(topic, isEmpty) =>
            isEmpty && (
              <div className="mt-4">
                <ActionForm
                  action={deleteUnitTopic}
                  buttonLabel="Xóa chuyên đề"
                  confirmMessage={`Xóa chuyên đề "${topic.name}"?`}
                  quiet
                >
                  <input type="hidden" name="topicId" value={topic.id} />
                </ActionForm>
              </div>
            )
          }
          addTopic={
            <div className="mt-4">
              <ActionForm
                action={createUnitTopic}
                buttonLabel="Thêm chuyên đề"
                resetOnSuccess
              >
                <input type="hidden" name="classId" value={classRow.id} />
                <Field label="Tên chuyên đề mới">
                  <input
                    name="name"
                    required
                    maxLength={100}
                    autoComplete="off"
                    placeholder="Ví dụ: Câu điều kiện"
                    className={inputClass}
                  />
                </Field>
              </ActionForm>
            </div>
          }
        />
      ) : (
        <p className="text-sm text-red-600">
          Không tải được bài, vui lòng tải lại trang.
        </p>
      )}
    </PageShell>
  );
}
