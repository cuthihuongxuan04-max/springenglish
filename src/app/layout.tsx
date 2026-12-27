import type { Metadata } from "next";
import { Playpen_Sans } from "next/font/google";
import "./globals.css";

// Một kiểu chữ cho cả trang web
const playpen = Playpen_Sans({
  subsets: ["latin", "vietnamese"],
  variable: "--font-playpen",
});

export const metadata: Metadata = {
  title: "Spring English",
  description: "Luyện shadowing tiếng Anh cùng Spring English",
  appleWebApp: { title: "Spring English" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${playpen.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-medium">{children}</body>
    </html>
  );
}
