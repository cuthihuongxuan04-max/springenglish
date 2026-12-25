"use client";

import { useState } from "react";
import Field, { inputClass } from "@/components/field";
import { skillLabels } from "@/lib/homework";
import { testSkills, type TestSkill } from "@/lib/progress";

export type ScoreRow = {
  id: string;
  name: string | null | undefined;
  scores?: Partial<Record<TestSkill, number | null>>;
};

// Mỗi mini test có thể chỉ kiểm tra vài kỹ năng. Kỹ năng bị tắt thì ẩn ô điểm và
// không gửi đi, nhưng số đã gõ vẫn còn nếu bật lại.
export default function MiniTestScores({ rows }: { rows: ScoreRow[] }) {
  const [tested, setTested] = useState<TestSkill[]>(() => {
    // Sửa bài cũ thì bật đúng những kỹ năng đã có điểm
    const saved = testSkills.filter((skill) =>
      rows.some(({ scores }) => typeof scores?.[skill] === "number"),
    );
    return saved.length > 0 ? saved : [...testSkills];
  });

  function toggle(skill: TestSkill) {
    const next = tested.includes(skill)
      ? tested.filter((item) => item !== skill)
      : [...tested, skill];
    if (next.length > 0) setTested(next);
  }

  return (
    <>
      <div>
        <p id="tested-skills" className="mb-2 text-sm font-medium">
          Bài này kiểm tra kỹ năng nào? Bấm để tắt kỹ năng không có.
        </p>
        <div
          role="group"
          aria-labelledby="tested-skills"
          className="flex flex-wrap gap-2"
        >
          {testSkills.map((skill) => {
            const isOn = tested.includes(skill);
            return (
              <button
                key={skill}
                type="button"
                aria-pressed={isOn}
                onClick={() => toggle(skill)}
                className={`rounded-full border px-4 py-2 text-sm font-medium ${
                  isOn
                    ? "border-accent-dark bg-accent-dark text-white"
                    : "border-accent-dark/30 text-foreground/50 line-through"
                }`}
              >
                {skillLabels[skill]}
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-sm text-foreground/70">
        Điểm từ 0 đến 10. Em nào vắng thì để trống.
      </p>
      {rows.map(({ id, name, scores }) => (
        <fieldset
          key={id}
          className="min-w-0 border-b border-accent-dark/10 pb-4"
        >
          <legend className="mb-2 break-words font-medium">{name}</legend>
          <input type="hidden" name="studentId" value={id} />
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {testSkills.map((skill) => {
              const isOn = tested.includes(skill);
              return (
                <div key={skill} className={isOn ? "min-w-0" : "hidden"}>
                  <Field label={skillLabels[skill]}>
                    <input
                      type="number"
                      name={`${skill}-${id}`}
                      min={0}
                      max={10}
                      step={0.1}
                      inputMode="decimal"
                      disabled={!isOn}
                      defaultValue={scores?.[skill] ?? ""}
                      className={`${inputClass} w-full px-2`}
                    />
                  </Field>
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
    </>
  );
}
