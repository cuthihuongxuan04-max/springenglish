"use client";

import { useEffect, useRef, useState } from "react";
import AnswerKeyField from "@/components/answer-key-field";
import HomeworkFileField from "@/components/homework-file-field";
import VideoGapField from "@/components/video-gap-field";
import WorksheetField from "@/components/worksheet-field";

const modes = {
  web: "Làm trên web",
  video: "Xem YouTube, điền từ",
  file: "Nộp file",
};
type Mode = keyof typeof modes;
const exerciseSkills = ["listening", "reading", "mixed"];
const opensOnWeb = (skill: string) =>
  skill === "listening" || skill === "mixed";

// Post-class và bài nghe thì mở sẵn "Làm trên web"; giáo viên đã tự chọn thì giữ nguyên lựa chọn đó
export default function HomeworkMode() {
  const [mode, setMode] = useState<Mode>("file");
  const [skill, setSkill] = useState("");
  // Giao xong thì các ô file cũng phải trống lại
  const [version, setVersion] = useState(0);
  const picked = useRef(false);
  const root = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    const form = root.current?.form;
    if (!form) return;
    const follow = (event: Event) => {
      const field = event.target;
      if (field instanceof HTMLSelectElement && field.name === "skill") {
        setSkill(field.value);
        // Xem video điền từ là bài nghe
        if (field.value !== "listening") {
          setMode((old) => (old === "video" ? "web" : old));
        }
        if (opensOnWeb(field.value) && !picked.current) setMode("web");
      }
      if (
        field instanceof HTMLSelectElement &&
        field.name === "stage" &&
        !picked.current
      ) {
        const skillField = form.elements.namedItem("skill");
        const isOpen =
          skillField instanceof HTMLSelectElement &&
          opensOnWeb(skillField.value);
        setMode(field.value === "post" || isOpen ? "web" : "file");
      }
    };
    const reset = () => {
      picked.current = false;
      setMode("file");
      setSkill("");
      setVersion((old) => old + 1);
    };
    form.addEventListener("change", follow);
    form.addEventListener("reset", reset);
    return () => {
      form.removeEventListener("change", follow);
      form.removeEventListener("reset", reset);
    };
  }, []);

  function choose(value: Mode) {
    picked.current = true;
    setMode(value);
    const field = root.current?.form?.elements.namedItem("skill");
    if (value === "video" && field instanceof HTMLSelectElement) {
      field.value = "listening";
      setSkill("listening");
    }
  }

  return (
    <fieldset ref={root} className="flex min-w-0 flex-col gap-4">
      <legend className="mb-1 text-sm font-medium text-foreground/80">
        Học sinh làm bài thế nào
      </legend>
      <input
        type="hidden"
        name="mode"
        value={mode === "file" ? "file" : "web"}
      />
      <div className="flex flex-wrap gap-2 text-sm">
        {(Object.keys(modes) as Mode[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => choose(value)}
            className={`rounded-full px-4 py-2 font-medium ${
              mode === value
                ? "bg-accent-dark text-white"
                : "bg-background text-accent-dark"
            }`}
          >
            {modes[value]}
          </button>
        ))}
      </div>
      {mode === "video" ? (
        <VideoGapField key={version} />
      ) : mode === "web" ? (
        exerciseSkills.includes(skill) ? (
          <HomeworkFileField key={`${skill}-${version}`} skill={skill} />
        ) : (
          <WorksheetField />
        )
      ) : (
        <AnswerKeyField label="Đáp án để web tự chấm, không bắt buộc" />
      )}
    </fieldset>
  );
}
