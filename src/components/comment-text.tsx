import { COMMENT_STAR } from "@/lib/progress";

const COMMENT_TIP = "Gợi ý:";

// Dòng bắt đầu bằng ngôi sao: tách ngôi sao ra lề, in đậm tên mục (phần trước dấu hai chấm)
// và in xanh phần gợi ý.
// Dòng khác giữ nguyên, để nhận xét giáo viên tự viết vẫn hiện đúng.
export default function CommentText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2">
      {text.split("\n").map((line, index) => {
        if (!line.startsWith(COMMENT_STAR)) {
          return line.trim() ? (
            <p key={index} className="break-words">
              {line}
            </p>
          ) : null;
        }
        const content = line.slice(COMMENT_STAR.length).trim();
        const colon = content.indexOf(":");
        const tipAt = content.indexOf(COMMENT_TIP, colon + 1);
        const end = tipAt === -1 ? content.length : tipAt;
        return (
          <p key={index} className="flex gap-2">
            <span aria-hidden="true">{COMMENT_STAR}</span>
            <span className="min-w-0 break-words">
              <span className="font-medium text-accent-dark">
                {content.slice(0, colon + 1)}
              </span>
              {content.slice(colon + 1, end)}
              <span className="text-accent-dark">{content.slice(end)}</span>
            </span>
          </p>
        );
      })}
    </div>
  );
}
