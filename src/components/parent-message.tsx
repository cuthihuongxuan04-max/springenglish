"use client";

import { useState, type ReactNode } from "react";
import { inputClass } from "@/components/field";

const button =
  "rounded-full border border-accent-dark/30 px-5 py-3 text-sm font-medium text-accent-dark disabled:opacity-60";
const mainButton =
  "rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white";

// Các việc với một kỳ học phí. Mỗi lúc chỉ hiện nút cần bấm tiếp, còn lại nằm sau dấu ⋯
export default function ParentMessage({
  name,
  text,
  phone,
  qrUrl,
  isSent,
  markSent,
  unmarkSent,
  markPaid,
}: {
  name: string;
  text: string;
  phone: string | null;
  qrUrl: string | null;
  isSent: boolean;
  // Các nút lưu lại, trang học phí tạo sẵn
  markSent: ReactNode;
  unmarkSent: ReactNode;
  markPaid: ReactNode;
}) {
  const [draft, setDraft] = useState(text);
  const [note, setNote] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  // Đã bấm gửi thì mới tới bước mã QR và đánh dấu
  const [isStarted, setIsStarted] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  async function copy(write: () => Promise<void>, done: string) {
    try {
      await write();
      setNote(done);
      return true;
    } catch {
      setNote("Không chép được. Bấm lại, hoặc bấm ⋯ rồi tự chép tin nhắn.");
      return false;
    }
  }

  async function send() {
    // Phải chép xong mới mở Zalo, vì sang trang khác rồi thì trình duyệt không cho chép nữa
    const isCopied = await copy(
      () => navigator.clipboard.writeText(draft),
      phone
        ? "Đã chép tin nhắn. Dán vào khung chat Zalo."
        : "Đã chép tin nhắn. Mở Zalo rồi dán vào.",
    );
    if (!isCopied) return;
    setIsStarted(true);
    if (!phone) return;
    const zalo = window.open(`https://zalo.me/${phone}`, "_blank");
    if (zalo) zalo.opener = null;
    setIsBlocked(!zalo);
  }

  const sendButton = (
    <button
      type="button"
      className={isSent || isStarted ? button : mainButton}
      onClick={send}
    >
      {!phone ? "Chép tin nhắn" : isSent ? "Gửi lại Zalo" : "Gửi Zalo"}
    </button>
  );
  const qrButton = qrUrl && (
    <button
      type="button"
      className={button}
      onClick={() =>
        copy(
          () =>
            navigator.clipboard.write([
              new ClipboardItem({
                "image/png": fetch(qrUrl).then((response) => {
                  if (!response.ok) throw new Error("no image");
                  return response.blob();
                }),
              }),
            ]),
          "Đã chép mã QR. Dán vào cùng khung chat.",
        )
      }
    >
      Chép mã QR
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-2">
        {isSent ? markPaid : sendButton}
        {isStarted && qrButton}
        {isStarted && !isSent && markSent}
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-label={`Thêm lựa chọn cho ${name}`}
          className="flex size-11 items-center justify-center rounded-full text-xl font-bold text-accent-dark hover:bg-accent/40"
        >
          ⋯
        </button>
      </div>
      <p aria-live="polite" className="text-sm text-accent-dark empty:hidden">
        {note}
      </p>
      {isBlocked && (
        <a
          href={`https://zalo.me/${phone}`}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start text-sm font-medium text-accent-dark underline"
        >
          Trình duyệt chặn mở Zalo, bấm vào đây để mở
        </a>
      )}
      {isOpen && (
        <>
          <div className="flex flex-wrap items-start gap-2">
            {isSent && sendButton}
            {!isStarted && qrButton}
            {isSent ? unmarkSent : !isStarted && markSent}
            {!isSent && markPaid}
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium text-foreground/80">
            Sửa tin nhắn trước khi gửi
            <textarea
              rows={14}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className={`${inputClass} w-full`}
            />
          </label>
        </>
      )}
    </div>
  );
}
