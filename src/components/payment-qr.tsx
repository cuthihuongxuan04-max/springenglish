"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { QR_BUCKET, qrPath } from "@/lib/payment-qr";
import { createClient } from "@/lib/supabase/client";

const MAX_BYTES = 2 * 1024 * 1024;

// Trình duyệt chỉ chép được ảnh PNG, nên đổi sang PNG trước khi lưu
async function toPng(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  for (let side = 1200; side >= 500; side -= 200) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("too large");
}

export default function PaymentQr({
  teacherId,
  url,
}: {
  teacherId: string;
  url: string | null;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  function upload(file: File) {
    setMessage({});
    startTransition(async () => {
      try {
        const { error } = await createClient()
          .storage.from(QR_BUCKET)
          .upload(qrPath(teacherId), await toPng(file), {
            contentType: "image/png",
            upsert: true,
          });
        if (error) throw error;
        setMessage({ success: "Đã lưu mã QR." });
        router.refresh();
      } catch {
        setMessage({ error: "Không lưu được ảnh này, hãy thử lại hoặc chọn ảnh khác." });
      }
    });
  }

  return (
    <details
      open={!url}
      className="rounded-2xl border border-accent-dark/20 px-4 py-3"
    >
      <summary className="cursor-pointer font-medium text-accent-dark">
        Mã QR nhận học phí {url ? "(đã có)" : "(chưa có)"}
      </summary>
      <div className="mt-3 flex flex-col gap-3 text-sm">
        <p className="text-foreground/70">
          Chọn ảnh mã QR ngân hàng của bạn. Chỉ cần làm một lần, dùng cho mọi
          lớp.
        </p>
        {url && (
          // eslint-disable-next-line @next/next/no-img-element -- link tạm của kho riêng tư
          <img
            src={url}
            alt="Mã QR nhận học phí"
            className="w-40 self-start rounded-xl"
          />
        )}
        <input
          type="file"
          accept="image/*"
          aria-label="Chọn ảnh mã QR"
          disabled={pending}
          className="min-w-0"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) upload(file);
          }}
        />
        <p aria-live="polite" className="empty:hidden">
          {pending && "Đang lưu..."}
          {message.error && (
            <span className="text-red-600">{message.error}</span>
          )}
          {message.success && (
            <span className="text-accent-dark">{message.success}</span>
          )}
        </p>
      </div>
    </details>
  );
}
