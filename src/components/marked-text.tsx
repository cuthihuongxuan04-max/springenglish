import { splitUnderlined } from "@/lib/units";

// Chữ trong ngoặc vuông được gạch chân: work[ed]
export default function MarkedText({ text }: { text: string }) {
  return (
    <span lang="en" className="break-words">
      {splitUnderlined(text).map((part, index) =>
        part.underlined ? (
          <u key={index} className="underline-offset-4">
            {part.text}
          </u>
        ) : (
          part.text
        )
      )}
    </span>
  );
}
