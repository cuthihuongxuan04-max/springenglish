import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { ONCE_COOKIE, loginCookieOptions } from "@/lib/supabase/remember";

// Một lượt mở trang chỉ dùng chung một kết nối
export const createClient = cache(async () => {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            const once = cookieStore.has(ONCE_COOKIE);
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, loginCookieOptions(options, once)),
            );
          } catch {
            // called from a Server Component; ignore if middleware refreshes sessions
          }
        },
      },
    },
  );
});
