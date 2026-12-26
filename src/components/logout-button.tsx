"use client";

import { createClient } from "@/lib/supabase/client";

export default function LogoutButton() {
  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    // Tải lại hẳn để không còn sót trang nào của người vừa thoát
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- cố ý tải lại
    window.location.assign("/");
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
