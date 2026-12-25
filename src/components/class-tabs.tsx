import Link from "next/link";

export default function ClassTabs({
  classes,
  selectedId,
  path,
  query,
}: {
  classes: { id: string; name: string }[];
  selectedId: string;
  path: string;
  query: Record<string, string>;
}) {
  return (
    <ul aria-label="Chọn lớp" className="mb-6 flex flex-wrap gap-2 text-sm">
      {classes.map((item) => (
        <li key={item.id} className="min-w-0">
          <Link
            href={{ pathname: path, query: { ...query, class: item.id } }}
            aria-current={item.id === selectedId ? "true" : undefined}
            className={`block break-words rounded-xl border px-4 py-2 font-medium ${
              item.id === selectedId
                ? "border-accent-dark bg-accent-dark/10 text-accent-dark"
                : "border-accent-dark/20 text-foreground/70"
            }`}
          >
            {item.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
