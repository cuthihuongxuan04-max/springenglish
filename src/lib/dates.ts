// Ngày dạng "2026-12-24", tháng dạng "2026-12", luôn theo giờ Việt Nam

export function todayInVietnam() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
}

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function isMonth(value: unknown): value is string {
  return typeof value === "string" && isDate(`${value}-01`);
}

export function shiftMonth(month: string, by: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return date.toISOString().slice(0, 7);
}

export function formatDate(date: string) {
  return date.split("-").reverse().join("/");
}

export function formatMonth(month: string) {
  return month.split("-").reverse().join("/");
}

// Ô chọn giờ không kèm múi giờ, luôn hiểu là giờ Việt Nam (+7, không đổi theo mùa)
export function fromInputTime(value: string) {
  return new Date(`${value}:00+07:00`);
}

// "vừa xong", "5 phút trước"... quá 7 ngày thì ghi ngày
export function timeAgo(value: string, now = Date.now()) {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} giờ trước`;
  const days = Math.floor(minutes / (24 * 60));
  if (days <= 7) return `${days} ngày trước`;
  return formatDate(toInputTime(value).slice(0, 10));
}

export function toInputTime(value: string) {
  const inVietnam = new Date(new Date(value).getTime() + 7 * 60 * 60 * 1000);
  return inVietnam.toISOString().slice(0, 16);
}
