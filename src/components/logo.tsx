import Image from "next/image";
import logo from "@/assets/logo.png";

// size: cạnh hiển thị (px). Chữ "Spring English" luôn nằm cạnh nên ảnh không cần mô tả.
export default function Logo({ size }: { size: number }) {
  return (
    <Image
      src={logo}
      alt=""
      width={size}
      height={size}
      loading="eager"
      className="shrink-0"
    />
  );
}
