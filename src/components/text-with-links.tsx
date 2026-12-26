// Giữ xuống dòng và cho bấm vào các link trong chữ giáo viên gõ
export default function TextWithLinks({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
      {text.split(/(https?:\/\/\S+)/).map((part, index) =>
        index % 2 === 1 ? (
          <a
            key={index}
            href={part}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent-dark underline"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}
