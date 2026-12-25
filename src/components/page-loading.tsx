import { SceneBackground } from "@/components/characters";
import Logo from "@/components/logo";

// Hiện ngay khi bấm sang trang khác, trong lúc chờ dữ liệu
export default function PageLoading() {
  return (
    <div className="flex flex-1 flex-col items-center px-4 py-8 sm:px-6 sm:py-16">
      <div
        role="status"
        className="flex min-h-80 w-full max-w-6xl flex-col items-center justify-center gap-3 rounded-3xl panel px-5 py-8 sm:px-8 sm:py-10"
      >
        <div className="motion-safe:animate-pulse">
          <Logo size={64} />
        </div>
        <p className="text-sm text-foreground/70">Đang tải...</p>
      </div>
      <SceneBackground />
    </div>
  );
}
