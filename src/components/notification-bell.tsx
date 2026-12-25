"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { formatDateTime } from "@/lib/homework";
import { timeAgo } from "@/lib/dates";
import type { Area } from "@/lib/roles";
import { createClient } from "@/lib/supabase/client";

type Item = {
  id: string;
  message: string;
  detail: string;
  href: string;
  urgent: boolean;
  unread: boolean;
};

const RELOAD_EVERY_MS = 60_000;

type NotificationRow = {
  id: string;
  kind: string;
  message: string;
  path: string;
  created_at: string;
  read_at: string | null;
  classes: { name: string };
};
type ReminderRow = {
  kind: "lesson" | "homework";
  id: string;
  title: string;
  class_name: string;
  review_due_at: string;
  waiting: number;
};

async function loadStudentItems(): Promise<Item[] | null> {
  const { data } = await createClient()
    .from("notifications")
    .select("id, kind, message, path, created_at, read_at, classes(name)")
    .order("created_at", { ascending: false })
    .limit(30)
    .overrideTypes<NotificationRow[], { merge: false }>();
  return (
    data?.map((row) => ({
      id: row.id,
      message: row.message,
      detail: `${row.classes.name}, ${timeAgo(row.created_at)}`,
      href: row.path,
      urgent: row.kind === "redo" || row.kind === "warning",
      unread: row.read_at === null,
    })) ?? null
  );
}

// Nhắc nhận xét còn hiện đến khi giáo viên nhận xét hết
async function loadTeacherItems(): Promise<Item[] | null> {
  const { data } = await createClient().rpc("review_reminders");
  return (
    (data as ReminderRow[] | null)?.map((row) => {
      const overdue = new Date(row.review_due_at).getTime() < Date.now();
      return {
        id: row.id,
        message: `${row.title}: ${row.waiting} em chờ nhận xét`,
        detail: `${row.class_name}, ${overdue ? "đã quá hạn" : "hạn"} ${formatDateTime(row.review_due_at)}`,
        href: `/teacher/${row.kind === "lesson" ? "lessons" : "homework"}/${row.id}`,
        urgent: overdue,
        unread: true,
      };
    }) ?? null
  );
}

// Nút chuông ở góc trên. children là nút đứng cạnh, bảng thông báo mở ra dưới cả hai.
export default function NotificationBell({
  area,
  children,
}: {
  area: Area;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<Item[]>();
  const [open, setOpen] = useState(false);
  const unread = items?.filter((item) => item.unread).length ?? 0;

  const reload = useCallback(async () => {
    try {
      const loaded = await (area === "teacher"
        ? loadTeacherItems()
        : loadStudentItems());
      // Lỗi mạng thì giữ danh sách cũ, lần sau tải lại
      if (loaded) setItems(loaded);
    } catch {}
  }, [area]);

  useEffect(() => {
    const reloadIfVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    // Chờ trang hiện xong rồi mới tải lần đầu
    const first = setTimeout(reload);
    const timer = setInterval(reloadIfVisible, RELOAD_EVERY_MS);
    document.addEventListener("visibilitychange", reloadIfVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", reloadIfVisible);
    };
  }, [reload]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  // Không có id là đọc hết
  function markRead(id?: string) {
    if (area === "teacher") return;
    setItems((before) =>
      before?.map((item) =>
        id === undefined || item.id === id ? { ...item, unread: false } : item,
      ),
    );
    createClient()
      .rpc("mark_notifications_read", { p_id: id ?? null })
      .then(({ error }) => {
        if (error) reload();
      });
  }

  return (
    <div ref={box} className="relative flex shrink-0 items-center gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-label={unread > 0 ? `Thông báo, ${unread} mới` : "Thông báo"}
        onClick={() => {
          if (!open) reload();
          setOpen(!open);
        }}
        className="relative flex size-10 items-center justify-center rounded-full bg-background text-accent-dark hover:bg-accent/40"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-5"
          fill="currentColor"
        >
          <path d="M12 2a6 6 0 0 0-6 6v4.2l-1.7 3A1.2 1.2 0 0 0 5.3 17h13.4a1.2 1.2 0 0 0 1-1.8l-1.7-3V8a6 6 0 0 0-6-6Zm-2.6 16.5a2.7 2.7 0 0 0 5.2 0Z" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {children}

      {open && (
        <section
          aria-label="Thông báo"
          className="absolute right-0 top-full z-20 mt-2 max-h-[70vh] w-80 max-w-[calc(100vw-4.5rem)] overflow-y-auto rounded-2xl border border-accent-dark/20 bg-card p-2 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 px-2 py-2">
            <h2 className="font-bold text-accent-dark">
              {area === "teacher" ? "Nhắc nhận xét" : "Thông báo"}
            </h2>
            {area === "student" && unread > 0 && (
              <button
                type="button"
                onClick={() => markRead()}
                className="text-sm font-medium text-accent-dark"
              >
                Đọc hết
              </button>
            )}
          </div>
          {items === undefined && (
            <p className="px-2 py-3 text-sm text-foreground/70">Đang tải...</p>
          )}
          {items?.length === 0 && (
            <p className="px-2 py-3 text-sm text-foreground/70">
              {area === "teacher"
                ? "Không có bài nào tới hạn nhận xét."
                : "Chưa có thông báo nào."}
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {items?.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={() => {
                    if (item.unread) markRead(item.id);
                    setOpen(false);
                  }}
                  className={`flex gap-2 rounded-xl px-2 py-2 text-sm hover:bg-accent/30 ${item.unread ? "bg-background" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block break-words ${item.unread ? "font-bold" : ""} ${item.urgent ? "text-red-600" : ""}`}
                    >
                      {item.message}
                    </span>
                    <span className="block break-words text-xs text-foreground/70">
                      {item.detail}
                    </span>
                  </span>
                  {item.unread && area === "student" && (
                    <span
                      aria-label="Chưa đọc"
                      role="img"
                      className="mt-1.5 size-2.5 shrink-0 rounded-full bg-accent-dark"
                    />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
