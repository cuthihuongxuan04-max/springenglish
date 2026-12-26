"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Characters from "@/components/characters";
import Logo from "@/components/logo";
import { areaOf, toRole, type Area } from "@/lib/roles";
import { createClient, rememberLogin } from "@/lib/supabase/client";

export default function LoginForm({ area }: { area: Area }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    rememberLogin(remember);
    const supabase = createClient();
    const { data, error: signInError } = await supabase.auth.signInWithPassword(
      {
        email,
        password,
      },
    );

    if (signInError || !data.user) {
      setError("Email hoặc mật khẩu không đúng.");
      setLoading(false);
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .single();

    router.push(`/${areaOf(toRole(profile?.role))}`);
    router.refresh();
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm rounded-3xl panel px-8 py-10">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <Logo size={112} />
          <h1 className="text-xl font-semibold text-accent-dark">
            {area === "teacher" ? "Giáo viên, trợ giảng" : "Học sinh"} đăng nhập
          </h1>
          <p className="text-sm text-foreground/70">
            Chào mừng quay lại Spring English
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="email"
              className="text-sm font-medium text-foreground/80"
            >
              Email
            </label>
            <input
              id="email"
              name="email"
              autoComplete="username"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl border border-accent-dark/20 px-4 py-2 outline-none focus:border-accent-dark"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="password"
              className="text-sm font-medium text-foreground/80"
            >
              Mật khẩu
            </label>
            <input
              id="password"
              name="password"
              autoComplete="current-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-xl border border-accent-dark/20 px-4 py-2 outline-none focus:border-accent-dark"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-3 py-1 text-sm font-medium text-foreground/80">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="size-5 shrink-0 accent-accent-dark"
            />
            Lưu đăng nhập cho lần sau
          </label>

          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
          >
            {loading ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm">
          <Link
            href={`/${area}/forgot-password`}
            className="font-medium text-accent-dark"
          >
            Quên mật khẩu?
          </Link>
        </p>

        <p className="mt-3 text-center text-sm text-foreground/70">
          Chưa có tài khoản?{" "}
          <Link
            href={`/${area}/signup`}
            className="font-medium text-accent-dark"
          >
            Đăng ký
          </Link>
        </p>

        <p className="mt-3 text-center text-sm">
          <Link href="/" className="text-foreground/70 underline">
            Về trang chủ
          </Link>
        </p>
      </div>
      {area === "student" && <Characters />}
    </div>
  );
}
