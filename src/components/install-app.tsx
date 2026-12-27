"use client";

import { useEffect, useState } from "react";

// Chrome trên Android báo sự kiện này khi web cài được, TypeScript chưa có sẵn kiểu
type InstallEvent = Event & { prompt: () => Promise<unknown> };

// Chỉ hiện trên điện thoại, và khi web chưa được mở từ màn hình chính
export default function InstallApp() {
  const [phone, setPhone] = useState<"iphone" | "android">();
  const [install, setInstall] = useState<InstallEvent>();

  useEffect(() => {
    const agent = navigator.userAgent;
    const isInstalled = window.matchMedia("(display-mode: standalone)").matches;
    if (!isInstalled) {
      // Máy chủ không biết đang mở bằng máy nào nên phải xem sau khi trang đã mở
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (/iPhone|iPad/.test(agent)) setPhone("iphone");
      else if (/Android/.test(agent)) setPhone("android");
    }
    const ready = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallEvent);
    };
    const installed = () => setPhone(undefined);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!phone) return null;
  const steps =
    phone === "iphone"
      ? [
          "Mở web này bằng Safari.",
          "Bấm nút Chia sẻ (ô vuông có mũi tên lên).",
          "Chọn Thêm vào MH chính, rồi bấm Thêm.",
          "Mở Spring English từ màn hình chính và đăng nhập lại một lần.",
        ]
      : [
          "Mở web này bằng Chrome.",
          "Bấm dấu ba chấm ở góc trên bên phải.",
          "Chọn Thêm vào màn hình chính, rồi bấm Cài đặt hoặc Thêm.",
        ];

  return (
    <details className="mt-8 rounded-2xl border border-accent-dark/20 px-4 py-3">
      <summary className="cursor-pointer font-medium text-accent-dark">
        Đưa web ra màn hình điện thoại
      </summary>
      {install ? (
        <button
          type="button"
          onClick={async () => {
            await install.prompt();
            // Mỗi lần trình duyệt báo chỉ hỏi được một lần
            setInstall(undefined);
          }}
          className="mt-3 rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white"
        >
          Thêm vào màn hình
        </button>
      ) : (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
    </details>
  );
}
