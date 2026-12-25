import Image from "next/image";
import background from "@/assets/student/background.webp";
import boy from "@/assets/student/boy.webp";
import girl from "@/assets/student/girl.webp";

export function StudentBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[-1] bg-white"
    >
      <Image
        src={background}
        alt=""
        fill
        preload
        placeholder="blur"
        sizes="100vw"
        className="object-cover object-bottom opacity-60"
      />
    </div>
  );
}

// Hai bạn học sinh trang trí, chỉ có ở trang đăng nhập và đăng ký của học sinh.
// Màn hình rộng: đứng yên hai bên thẻ nội dung (thẻ rộng tối đa 42rem).
// Màn hình hẹp: nằm cạnh nhau dưới thẻ.
export default function Characters() {
  const side =
    "xl:fixed xl:bottom-8 xl:z-[-1] xl:flex xl:w-[calc(50vw-21rem)] xl:justify-center xl:px-6";
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none mt-8 flex items-end justify-center gap-6"
    >
      <StudentBackground />
      <div className={`w-24 sm:w-32 xl:left-0 ${side}`}>
        <Image
          src={boy}
          alt=""
          loading="eager"
          sizes="(min-width: 1280px) 192px, 128px"
          className="w-full xl:max-w-48"
        />
      </div>
      <div className={`w-28 sm:w-36 xl:right-0 ${side}`}>
        <Image
          src={girl}
          alt=""
          loading="eager"
          sizes="(min-width: 1280px) 224px, 144px"
          className="w-full xl:max-w-56"
        />
      </div>
    </div>
  );
}
