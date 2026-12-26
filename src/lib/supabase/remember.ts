import type { CookieOptions } from "@supabase/ssr";

// Có dấu này nghĩa là chỉ đăng nhập lần này: đóng trình duyệt là thoát.
// Không có thì lưu đăng nhập cho lần sau.
export const ONCE_COOKIE = "dang-nhap-lan-nay";

// Cookie không ghi thời hạn thì trình duyệt tự xóa khi đóng. Lệnh xóa (thời hạn 0) giữ nguyên.
export function loginCookieOptions(options: CookieOptions, once: boolean) {
  if (!once || !options.maxAge) return options;
  const rest = { ...options };
  delete rest.maxAge;
  return rest;
}
