import { createClient } from "@supabase/supabase-js";

// Quyền cao nhất, bỏ qua mọi phân quyền: chỉ dùng ở máy chủ. Chưa cài khóa thì trả về null.
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
