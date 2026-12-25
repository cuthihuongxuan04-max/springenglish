"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LogoutButton() {
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      className="rounded-full border border-accent-dark/30 px-4 py-2 text-sm font-medium text-accent-dark hover:bg-accent-dark/5"
    >
      Đăng xuất
    </button>
  );
}
