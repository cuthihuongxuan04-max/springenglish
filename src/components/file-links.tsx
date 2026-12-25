import type { LinkedFile, StoredFile } from "@/lib/homework";

export default function FileLinks({
  files,
  links,
}: {
  files: StoredFile[];
  links: Map<string, LinkedFile>;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {files.map(({ path, name }) => {
        const url = links.get(path)?.url;
        return (
          <li key={path} className="break-words">
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-accent-dark underline"
              >
                {name}
              </a>
            ) : (
              <span className="text-foreground/70">
                {name} (không mở được, hãy tải lại trang)
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
