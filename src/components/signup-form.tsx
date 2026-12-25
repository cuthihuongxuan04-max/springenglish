"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Characters from "@/components/characters";
import Logo from "@/components/logo";
import { roleLabels, type Area, type Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/client";

export default function SignupForm({ area }: { area: Area }) {
  const router = useRouter();
  const [role, setRole] = useState<Role>(area);
  const [fullName, setFullName] = useState("");
  const [teacherCode, setTeacherCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    const supabase = createClient();
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          role,
          full_name: fullName.trim(),
          ...(role === "teacher" && { teacher_code: teacherCode.trim() }),
        },
      },
    });

    if (signUpError) {
      // Khi trigger kiểm tra mã từ chối, Supabase chỉ trả về câu lỗi chung này
      if (
        role === "teacher" &&
        signUpError.message.includes("Database error saving new user")
      ) {
        setError("Mã giáo viên không đúng.");
      } else if (signUpError.message.includes("already registered")) {
        setError("Email này đã được đăng ký.");
      } else {
        setError("Không thể đăng ký, vui lòng thử lại.");
      }
      setLoading(false);
      return;
    }

    if (!data.session) {
      setMessage("Đăng ký thành công! Vui lòng kiểm tra email để xác nhận tài khoản trước khi đăng nhập.");
      setLoading(false);
      return;
    }

    router.push(`/${area}`);
    router.refresh();
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm rounded-3xl panel px-8 py-10">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <Logo size={112} />
          <h1 className="text-xl font-semibold text-accent-dark">
            {roleLabels[role]} đăng ký
          </h1>
          <p className="text-sm text-foreground/70">Tạo tài khoản Spring English</p>
        </div>

        {message ? (
          <div className="flex flex-col gap-4 text-center">
            <p className="text-sm text-accent-dark">{message}</p>
            <Link
              href={`/${area}/login`}
              className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white"
            >
              Về trang đăng nhập
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="fullName" className="text-sm font-medium text-foreground/80">
                Họ tên
              </label>
              <input
                id="fullName"
                type="text"
                required
                maxLength={100}
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="rounded-xl border border-accent-dark/20 px-4 py-2 outline-none focus:border-accent-dark"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="email" className="text-sm font-medium text-foreground/80">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-xl border border-accent-dark/20 px-4 py-2 outline-none focus:border-accent-dark"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="password" className="text-sm font-medium text-foreground/80">
                Mật khẩu
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-xl border border-accent-dark/20 px-4 py-2 outline-none focus:border-accent-dark"
              />
            </div>

            {area === "teacher" && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium text-foreground/80">
                  Bạn là
                </legend>
                <div className="flex gap-3">
                  {(["teacher", "assistant"] as const).map((option) => (
                    <label
                      key={option}
                      className={`flex-1 cursor-pointer rounded-xl border px-4 py-2 text-center text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-accent-dark ${
                        role === option
                          ? "border-accent-dark bg-accent-dark/10 text-accent-dark"
                          : "border-accent-dark/20 text-foreground/70"
                      }`}
                    >
                      <input
                        type="radio"
                        name="role"
                        value={option}
                        checked={role === option}
                        onChange={() => setRole(option)}
                        className="sr-only"
                      />
                      {roleLabels[option]}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {role === "teacher" && (
              <div className="flex flex-col gap-1">
                <label htmlFor="teacherCode" className="text-sm font-medium text-foreground/80">
                  Mã giáo viên
                </label>
                <input
                  id="teacherCode"
                  type="text"
                  required
                  maxLength={100}
                  autoComplete="off"
                  value={teacherCode}
                  onChange={(e) => setTeacherCode(e.target.value)}
                  className="rounded-xl border border-accent-dark/20 px-4 py-2 outline-none focus:border-accent-dark"
                />
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white disabled:opacity-60"
            >
              {loading ? "Đang đăng ký..." : "Đăng ký"}
            </button>
          </form>
        )}

        {!message && (
          <p className="mt-6 text-center text-sm text-foreground/70">
            Đã có tài khoản?{" "}
            <Link href={`/${area}/login`} className="font-medium text-accent-dark">
              Đăng nhập
            </Link>
          </p>
        )}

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
