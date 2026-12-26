import {
  createBrowserClient,
  parseCookieHeader,
  serializeCookieHeader,
} from "@supabase/ssr";
import { ONCE_COOKIE, loginCookieOptions } from "@/lib/supabase/remember";

const readCookies = () =>
  parseCookieHeader(document.cookie).map(({ name, value }) => ({
    name,
    value: value ?? "",
  }));

const isOnce = () => readCookies().some(({ name }) => name === ONCE_COOKIE);

// Gọi trước khi đăng nhập
export function rememberLogin(remember: boolean) {
  document.cookie = serializeCookieHeader(ONCE_COOKIE, "1", {
    path: "/",
    sameSite: "lax",
    ...(remember && { maxAge: 0 }),
  });
}

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: readCookies,
        setAll(cookiesToSet) {
          const once = isOnce();
          for (const { name, value, options } of cookiesToSet) {
            document.cookie = serializeCookieHeader(
              name,
              value,
              loginCookieOptions(options, once),
            );
          }
          // Safari xóa cookie do trang tự ghi sau 7 ngày, nên nhờ máy chủ ghi lại
          if (!once && cookiesToSet.some(({ value }) => value)) {
            fetch("/api/keep-login", { method: "POST", keepalive: true }).catch(
              () => {},
            );
          }
        },
      },
    },
  );
}
