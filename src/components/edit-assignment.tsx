import { updateAssignment } from "@/app/teacher/homework/actions";
import ActionForm from "@/components/action-form";
import Field, { inputClass } from "@/components/field";
import { toInputTime } from "@/lib/dates";
import { skillLabels, stageLabels, type StoredFile } from "@/lib/homework";
import type { Sheet } from "@/lib/worksheet";

// Sửa tên, phần, kỹ năng, hạn nộp, hướng dẫn và file gửi kèm của bài đã giao
export default function EditAssignment({
  assignment,
  open,
  skillLocked,
}: {
  assignment: {
    id: string;
    class_id: string;
    title: string;
    instructions: string;
    skill: string;
    stage: string;
    due_at: string;
    files: StoredFile[];
    sheet: Sheet | null;
  };
  open: boolean;
  // Đã có em làm bài trên web thì không đổi kỹ năng, vì cách chấm dựa vào kỹ năng
  skillLocked: boolean;
}) {
  // Audio của từng bài nghe trong đề thì không bỏ được
  const audio = new Set(
    assignment.sheet?.exercises?.flatMap((item) => item.audio ?? []),
  );
  const removable = assignment.files.filter(({ path }) => !audio.has(path));
  return (
    <details
      open={open}
      className="rounded-2xl border border-accent-dark/20 px-4 py-3"
    >
      <summary className="cursor-pointer font-medium text-accent-dark">
        Sửa bài (tên, hạn nộp, hướng dẫn, file)
      </summary>
      <div className="mt-4">
        <ActionForm
          action={updateAssignment}
          buttonLabel="Lưu thay đổi"
          upload={{
            label: "Thêm file cho học sinh, không bắt buộc",
            audio: true,
            folder: "assignment",
          }}
        >
          <input type="hidden" name="assignmentId" value={assignment.id} />
          <input type="hidden" name="classId" value={assignment.class_id} />
          <Field label="Tên bài">
            <input
              name="title"
              required
              maxLength={200}
              autoComplete="off"
              defaultValue={assignment.title}
              className={inputClass}
            />
          </Field>
          <div className="flex flex-col gap-4 sm:flex-row">
            <Field label="Phần">
              <select
                name="stage"
                defaultValue={assignment.stage}
                className={inputClass}
              >
                {Object.entries(stageLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            {skillLocked ? (
              <input type="hidden" name="skill" value={assignment.skill} />
            ) : (
              <Field label="Kỹ năng">
                <select
                  name="skill"
                  defaultValue={assignment.skill}
                  className={inputClass}
                >
                  {Object.entries(skillLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Hạn nộp">
              <input
                type="datetime-local"
                name="dueAt"
                required
                defaultValue={toInputTime(assignment.due_at)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Hướng dẫn">
            <textarea
              name="instructions"
              rows={4}
              maxLength={10000}
              defaultValue={assignment.instructions}
              className={inputClass}
            />
          </Field>
          {removable.length > 0 && (
            <fieldset className="flex min-w-0 flex-col gap-2 text-sm">
              <legend className="mb-1 font-medium text-foreground/80">
                Chọn file muốn bỏ
              </legend>
              {removable.map(({ path, name }) => (
                <label key={path} className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    name="removeFile"
                    value={path}
                    className="size-4 shrink-0 accent-red-600"
                  />
                  <span className="min-w-0 break-words">{name}</span>
                </label>
              ))}
            </fieldset>
          )}
        </ActionForm>
      </div>
    </details>
  );
}
