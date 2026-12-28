import Link from "next/link";

// Hàng lọc nhỏ trên đầu danh sách bài. Phần đang lọc nằm trong địa chỉ trang.
export default function FilterLinks({
  options,
  param,
  path,
  classId,
  selected,
  counts,
  left,
}: {
  options: Record<string, string>;
  param: string;
  path: string;
  classId: string;
  selected: string | undefined;
  counts: Record<string, number>;
  // Số bài học sinh còn phải làm trong từng phần. Trang của giáo viên thì không có.
  left?: Record<string, number>;
}) {
  const note = (value: string) =>
    !left ? `${counts[value] ?? 0}` : left[value] ? `còn ${left[value]}` : "";
  const items = [
    { value: undefined, label: "Tất cả", note: "" },
    ...Object.entries(options).map(([value, label]) => ({
      value,
      label,
      note: note(value),
    })),
  ];
  return (
    <ul aria-label="Lọc bài" className="flex flex-wrap text-sm sm:gap-1">
      {items.map(({ value, label, note }) => (
        <li key={label}>
          <Link
            href={`${path}?${new URLSearchParams({
              class: classId,
              ...(value && { [param]: value }),
            })}`}
            scroll={false}
            aria-current={value === selected ? "true" : undefined}
            className={`block rounded-full px-2.5 py-2 font-medium sm:px-4 ${
              value === selected
                ? "bg-accent/40 text-accent-dark"
                : "text-foreground/70 hover:bg-accent-dark/5 hover:text-accent-dark"
            }`}
          >
            {label}
            {note && <span className="ml-1.5 font-normal">{note}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
