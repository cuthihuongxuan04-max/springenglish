import Link from "next/link";

// Các nút lớn để chọn một phần rồi mới hiện bài bên trong. Phần đang mở nằm
// trong địa chỉ trang, để bấm quay lại vẫn thấy đúng phần đó.
export default function ChoiceButtons({
  options,
  param,
  path,
  classId,
  query = {},
  selected,
  counts,
  left,
}: {
  options: Record<string, string>;
  param: string;
  path: string;
  classId?: string;
  query?: Record<string, string>;
  selected: string | undefined;
  counts: Record<string, number>;
  // Số bài học sinh còn phải làm trong từng phần. Trang của giáo viên thì không có.
  left?: Record<string, number>;
}) {
  const entries = Object.entries(options);
  const columns =
    { 2: "grid-cols-2", 4: "grid-cols-2 sm:grid-cols-4" }[entries.length] ??
    "grid-cols-3";
  return (
    <>
      <ul aria-label="Chọn phần" className={`grid gap-2 ${columns}`}>
        {entries.map(([value, label]) => {
          const isOpen = value === selected;
          const search = new URLSearchParams({
            ...(classId && { class: classId }),
            ...query,
            ...(!isOpen && { [param]: value }),
          }).toString();
          return (
            <li key={value}>
              <Link
                href={search ? `${path}?${search}` : path}
                scroll={false}
                aria-current={isOpen ? "true" : undefined}
                className={`flex h-full flex-col items-center rounded-2xl px-2 py-4 text-center font-medium ${
                  isOpen
                    ? "bg-accent-dark text-white"
                    : "bg-background text-accent-dark hover:bg-accent/40"
                }`}
              >
                {label}
                <span className="text-sm font-normal">
                  {!left || !counts[value]
                    ? `${counts[value] ?? 0} bài`
                    : left[value]
                      ? `Còn ${left[value]} bài`
                      : "Đã xong"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {selected === undefined && (
        <p className="text-sm text-foreground/70">
          Bấm vào một phần để xem bài.
        </p>
      )}
    </>
  );
}
