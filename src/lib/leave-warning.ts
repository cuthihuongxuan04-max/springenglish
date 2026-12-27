import { useEffect } from "react";

// Nhiều câu cùng có video chưa lưu thì vẫn chỉ hỏi một lần cho mỗi lần bấm
const asked = new WeakSet<Event>();

// Hỏi lại trước khi đóng trang, tải lại trang hoặc bấm sang trang khác của web
export function useLeaveWarning(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    function click(event: MouseEvent) {
      const link = (event.target as Element).closest?.("a[href]");
      const samePage =
        !link ||
        link.getAttribute("target") === "_blank" ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey;
      if (samePage || asked.has(event)) return;
      asked.add(event);
      if (window.confirm(message)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    window.addEventListener("beforeunload", beforeUnload);
    // Bắt ở window để chạy trước khi Next chuyển trang
    window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("click", click, true);
    };
  }, [active, message]);
}
