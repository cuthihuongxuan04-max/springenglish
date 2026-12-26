import ActionForm from "@/components/action-form";
import ClassNav from "@/components/class-nav";
import Field, { inputClass } from "@/components/field";
import PageShell from "@/components/page-shell";
import UnitBrowser from "@/components/unit-browser";
import WorkTools from "@/components/work-tools";
import { requireTeacherClass } from "@/lib/auth";
import { loadUnitBank } from "@/lib/unit-bank";
import { createUnitTopic, deleteUnitTopic, setUnitDue } from "./actions";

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
    <PageShell
      role={role}
      title={classRow.name}
      back={
        params.unit || params.topic
          ? `/teacher/units?class=${classRow.id}`
          : `/teacher/classes/${classRow.id}`
      }
    >
      <ClassNav
        role={role}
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
          dueTool={({ unit, topic }) => (
            <div className="rounded-2xl bg-background p-4">
              <ActionForm
                key={unit ?? topic}
                action={setUnitDue}
                buttonLabel="Đặt hạn cho tất cả"
              >
                <input type="hidden" name="classId" value={classRow.id} />
                <input type="hidden" name="unit" value={unit ?? ""} />
                <input type="hidden" name="topicId" value={topic ?? ""} />
                <Field
                  label={`Hạn nộp chung cho mọi bài trong ${unit ? `Unit ${unit}` : "chuyên đề này"}`}
                >
                  <input
                    type="datetime-local"
                    name="due"
                    required
                    className={inputClass}
                  />
                </Field>
              </ActionForm>
            </div>
          )}
          itemTools={(item) => (
            <WorkTools
              kind="unit"
              id={item.id}
              title={item.title}
              done={item.unit_results.length}
              editHref={`/teacher/units/${item.id}?class=${classRow.id}#sua`}
            />
          )}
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
