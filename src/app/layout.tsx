import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Spring English",
  description: "Luyện shadowing tiếng Anh cùng Spring English",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
