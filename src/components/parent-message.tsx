"use client";

import { useState } from "react";
import { inputClass } from "@/components/field";

const button =
  "rounded-full border border-accent-dark/30 px-4 py-2 text-sm font-medium text-accent-dark disabled:opacity-60";

export default function ParentMessage({
  text,
  phone,
  qrUrl,
}: {
  text: string;
  phone: string | null;
  qrUrl: string | null;
}) {
  const [draft, setDraft] = useState(text);
  const [note, setNote] = useState("");

  async function copy(write: () => Promise<void>, done: string) {
    try {
      await write();
      setNote(done);
    } catch {
      setNote("Không chép được. Hãy bấm lại, hoặc bôi đen rồi chép tay.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <details>
        <summary className="cursor-pointer text-sm font-medium text-accent-dark">
          Xem và sửa tin nhắn
        </summary>
        <textarea
          rows={14}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label="Tin nhắn gửi phụ huynh"
          className={`${inputClass} mt-2 w-full text-sm`}
        />
      </details>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          onClick={() =>
            copy(
              () => navigator.clipboard.writeText(draft),
              "Đã chép tin nhắn. Mở Zalo rồi dán vào."
            )
          }
        >
          1. Chép tin nhắn
        </button>
        {phone && (
          <a
            href={`https://zalo.me/${phone}`}
            target="_blank"
            rel="noopener noreferrer"
            className={button}
          >
            2. Mở Zalo {phone}
          </a>
        )}
        <button
          type="button"
          disabled={!qrUrl}
          className={button}
          onClick={() =>
            copy(
              () =>
                navigator.clipboard.write([
                  new ClipboardItem({
                    "image/png": fetch(qrUrl!).then((response) => {
                      if (!response.ok) throw new Error("no image");
                      return response.blob();
                    }),
                  }),
                ]),
              "Đã chép mã QR. Dán vào cùng khung chat."
            )
          }
        >
          3. Chép mã QR
        </button>
      </div>
      <p aria-live="polite" className="text-sm text-accent-dark empty:hidden">
        {note}
      </p>
    </div>
  );
}
