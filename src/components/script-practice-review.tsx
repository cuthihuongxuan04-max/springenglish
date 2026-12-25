import ScriptView from "@/components/script-view";
import {
  blankScript,
  gapsOf,
  splitScripts,
  type ScriptPractice,
} from "@/lib/guide";

// Bài điền script đã nộp: đúng màu xanh, sai màu đỏ kèm từ đúng
export default function ScriptPracticeReview({
  practice: { script, answers, results },
  titles,
}: {
  practice: ScriptPractice;
  // Tên các bài nghe, cùng thứ tự với script
  titles: string[];
}) {
  const parts = splitScripts(script);
  return parts.map((text, part) => {
    if (!text.trim()) return null;
    const words = gapsOf(text);
    const start = gapsOf(parts.slice(0, part).join("\n")).length;
    return (
      <div key={part} className="not-first:mt-6">
        {titles[part] && (
          <h3 className="mb-2 font-bold text-accent-dark">{titles[part]}</h3>
        )}
        <ScriptView
          script={blankScript(text)}
          part={part}
          slot={(at) =>
            results[start + at] ? (
              <b className="text-accent-dark">{answers[start + at]} ✓</b>
            ) : (
              <b>
                <span className="text-red-600">{answers[start + at]} ✗</span>{" "}
                <span className="text-accent-dark">({words[at]})</span>
              </b>
            )
          }
        />
      </div>
    );
  });
}
