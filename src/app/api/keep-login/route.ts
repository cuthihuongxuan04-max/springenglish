import { DEFAULT_COOKIE_OPTIONS } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ONCE_COOKIE } from "@/lib/supabase/remember";

// Ghi lại đúng cookie đăng nhập đang có, lần này từ máy chủ để Safari giữ lâu
export async function POST() {
  const store = await cookies();
  if (!store.has(ONCE_COOKIE)) {
    for (const { name, value } of store.getAll()) {
      if (/^sb-.+-auth-token(\.\d+)?$/.test(name)) {
        store.set(name, value, DEFAULT_COOKIE_OPTIONS);
      }
    }
  }
  return new Response(null, { status: 204 });
}
