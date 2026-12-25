import Link from "next/link";
import type { ReactNode } from "react";
import { SceneBackground } from "@/components/characters";
import DueDate from "@/components/due-date";
import Logo from "@/components/logo";
import LogoutButton from "@/components/logout-button";
import NotificationBell from "@/components/notification-bell";
import SectionNav from "@/components/section-nav";
import { areaOf, roleLabels, type Role } from "@/lib/roles";

export default function PageShell({
  role,
  title,
  subtitle,
  dueAt,
  back,
  studentClass,
  aside,
  children,
}: {
  role: Role;
  title: string;
  subtitle?: string;
  dueAt?: string;
  // Trang ngay trước trang này, có thì hiện mũi tên quay lại
  back?: string;
  // Lớp học sinh đang xem. Chưa vào lớp thì học sinh chưa có menu.
  studentClass?: { id: string; grade: number | null };
  // Khung phụ bên phải, màn hình hẹp thì nằm dưới
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center px-4 py-8 sm:px-6 sm:py-16">
      <div
        className={`flex w-full flex-col items-center gap-4 ${
          aside
            ? "min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between"
            : ""
        }`}
      >
        <div
          className={`w-full min-w-0 max-w-6xl ${aside ? "flex-1" : ""} rounded-3xl panel px-5 py-8 sm:px-8 sm:py-10`}
        >
          <div className="mb-6 flex items-center justify-between gap-2 sm:gap-4">
            <Link
              href={`/${areaOf(role)}`}
              className="flex min-w-0 items-center gap-2 sm:gap-3"
            >
              <Logo size={64} />
              <span className="min-w-0">
                <span className="block font-semibold sm:text-lg text-accent-dark">
                  Spring English
                </span>
                <span className="block text-sm text-foreground/70">
                  {roleLabels[role]}
                </span>
              </span>
            </Link>
            <NotificationBell area={areaOf(role)}>
              <LogoutButton />
            </NotificationBell>
          </div>
          {(areaOf(role) === "teacher" || studentClass) && (
            <SectionNav role={role} studentClass={studentClass} />
          )}
          <div className="mb-6 flex items-start gap-3">
            {back && (
              <Link
                href={back}
                aria-label="Quay lại"
                title="Quay lại"
                className="-mt-1 flex size-10 shrink-0 items-center justify-center rounded-full bg-background text-accent-dark hover:bg-accent/40"
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M19 12H5M11 6l-6 6 6 6" />
                </svg>
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="break-words text-xl font-semibold text-accent-dark">
                {title}
              </h1>
              {subtitle && (
                <p className="break-words text-sm text-foreground/70">
                  {subtitle}
                </p>
              )}
              {dueAt && <DueDate dueAt={dueAt} />}
            </div>
          </div>
          {children}
        </div>
        {aside && (
          <aside className="w-full max-w-2xl shrink-0 rounded-3xl panel px-4 py-6 min-[900px]:w-64 xl:w-80">
            {aside}
          </aside>
        )}
      </div>
      <SceneBackground />
    </div>
  );
}
