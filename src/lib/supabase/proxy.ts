import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ONCE_COOKIE, loginCookieOptions } from "@/lib/supabase/remember";

// Đã đăng nhập sẵn thì các trang này đưa thẳng vào trong, khỏi đăng nhập lại.
// Trang học sinh tự chuyển giáo viên và trợ giảng về đúng khu.
const SKIP_WHEN_SIGNED_IN: Record<string, string> = {
  "/": "/student",
  "/student/login": "/student",
  "/teacher/login": "/teacher",
};

export async function updateSession(request: NextRequest) {
  const once = request.cookies.has(ONCE_COOKIE);
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(
              name,
              value,
              loginCookieOptions(options, once),
            ),
          );
        },
      },
    },
  );

  // Gia hạn đăng nhập khi sắp hết giờ. Chữ ký được kiểm tra ngay tại đây, khỏi hỏi Supabase.
  const { data } = await supabase.auth.getClaims();

  const inside = SKIP_WHEN_SIGNED_IN[request.nextUrl.pathname];
  if (inside && data?.claims) {
    const response = NextResponse.redirect(new URL(inside, request.url));
    supabaseResponse.cookies
      .getAll()
      .forEach((cookie) => response.cookies.set(cookie));
    return response;
  }

  return supabaseResponse;
}
