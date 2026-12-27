"use client";

// Chỉ hiện khi cả khung trang bị lỗi, nên không dùng được kiểu chữ và màu chung của web
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="vi">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          padding: "4rem 1rem",
          textAlign: "center",
        }}
      >
        <title>Spring English</title>
        <h1 style={{ color: "#3a7d12", fontSize: "1.25rem" }}>
          Trang chưa mở được
        </h1>
        <p>Bạn đợi một chút rồi bấm Thử lại nhé.</p>
        <button
          type="button"
          onClick={() => retry()}
          style={{
            background: "#3a7d12",
            border: 0,
            borderRadius: "999px",
            color: "#fff",
            font: "inherit",
            padding: "0.75rem 1.5rem",
          }}
        >
          Thử lại
        </button>
      </body>
    </html>
  );
}
