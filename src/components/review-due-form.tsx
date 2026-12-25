import { saveReviewDue } from "@/app/teacher/review-due-actions";
import ActionForm from "@/components/action-form";
import Field, { inputClass } from "@/components/field";
import { toInputTime } from "@/lib/dates";

// Chỗ giáo viên tự đặt hạn nhận xét bài cho học sinh
export default function ReviewDueForm({
  kind,
  id,
  dueAt,
}: {
  kind: "lesson" | "homework";
  id: string;
  dueAt: string | null;
}) {
  return (
    <section className="rounded-2xl border border-accent-dark/20 px-4 py-3">
      <ActionForm action={saveReviewDue} buttonLabel="Lưu hạn nhận xét" quiet>
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={id} />
        <Field label="Hạn bạn nhận xét bài (để trống là không nhắc)">
          <input
            type="datetime-local"
            name="reviewDue"
            defaultValue={dueAt ? toInputTime(dueAt) : ""}
            className={inputClass}
          />
        </Field>
      </ActionForm>
    </section>
  );
}
