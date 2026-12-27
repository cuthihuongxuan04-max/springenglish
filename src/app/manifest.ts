import type { MetadataRoute } from "next";

// Để điện thoại đưa web ra màn hình chính và mở lên như một ứng dụng
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Spring English",
    short_name: "Spring English",
    description: "Luyện tiếng Anh cùng Spring English",
    lang: "vi",
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/app-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
