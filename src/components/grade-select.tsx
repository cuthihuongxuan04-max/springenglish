import Field, { inputClass } from "@/components/field";
import { gradeLabels } from "@/lib/units";

export default function GradeSelect({ grade }: { grade?: number | null }) {
  return (
    <Field label="Loại lớp">
      <select name="grade" defaultValue={grade ?? ""} className={inputClass}>
        <option value="">IELTS và lớp khác</option>
        {Object.entries(gradeLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </Field>
  );
}
