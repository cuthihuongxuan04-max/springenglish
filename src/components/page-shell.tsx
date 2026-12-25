import Link from "next/link";
import type { ReactNode } from "react";
import { StudentBackground } from "@/components/characters";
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
  studentClass,
  aside,
  children,
}: {
  role: Role;
  title: string;
  subtitle?: string;
  dueAt?: string;
  // Lớp học sinh đang xem. Chưa vào lớp thì học sinh chưa có menu.
  studentClass?: { id: string; grade: number | null };
  // Khung phụ bên phải, màn hình hẹp thì nằm dưới
  aside?: ReactNode;
  children: ReactNode;
}) {
  // Học sinh làm bài ngay trong khung nên khung rộng hơn của giáo viên
  const isStudent = areaOf(role) === "student";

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
          className={`w-full min-w-0 ${isStudent ? "max-w-6xl" : "max-w-2xl"} ${aside ? "flex-1" : ""} rounded-3xl panel px-5 py-8 sm:px-8 sm:py-10`}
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
          <div className="mb-6">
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
          {children}
        </div>
        {aside && (
          <aside className="w-full max-w-2xl shrink-0 rounded-3xl panel px-4 py-6 min-[900px]:w-64 xl:w-80">
            {aside}
          </aside>
        )}
      </div>
      {isStudent && <StudentBackground />}
    </div>
  );
}
