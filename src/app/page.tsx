import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import boy from "@/assets/home/boy.webp";
import girl from "@/assets/home/girl.webp";
import plane from "@/assets/home/plane.webp";
import Logo from "@/components/logo";


function AreaLinks() {
  return (
    <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
      <Link
        href="/student"
        className="rounded-full bg-accent-dark px-7 py-4 text-center font-bold text-white transition-colors hover:bg-foreground"
      >
        Tôi là học sinh
      </Link>
      <Link
        href="/teacher"
        className="rounded-full border border-white bg-card/80 px-7 py-4 text-center font-bold text-accent-dark transition-colors hover:bg-card"
      >
        Tôi là giáo viên
      </Link>
    </div>
  );
}

function Sparkle({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`absolute fill-[#ffd84d] ${className}`}
    >
      <path d="M12 0c1.2 7.2 4.8 10.8 12 12-7.2 1.2-10.8 4.8-12 12-1.2-7.2-4.8-10.8-12-12C7.2 10.8 10.8 7.2 12 0Z" />
    </svg>
  );
}

function Scene() {
  return (
    <div className="relative mx-auto aspect-[1480/980] w-full max-w-2xl">
      <div className="absolute inset-x-[12%] inset-y-[4%] rounded-[50%] bg-card/60" />
      <div className="absolute left-[74%] top-0 w-[15%] motion-safe:animate-float-slow">
        <Image src={plane} alt="" sizes="110px" />
      </div>
      <Sparkle className="left-[6%] top-[14%] w-[4%]" />
      <Sparkle className="left-[50%] top-[4%] w-[5%]" />
      <Sparkle className="left-[95%] top-[30%] w-[4%]" />
      <Sparkle className="left-[22%] top-[92%] w-[3.5%]" />
      <div className="absolute left-0 top-[4%] w-[50.6%] motion-safe:animate-float">
        <Image
          src={boy}
          alt="Bạn nam mặc đồng phục Spring English ngồi đọc sách trên máy bay giấy"
          sizes="(min-width: 1024px) 340px, 50vw"
          loading="eager"
        />
      </div>
      <div className="absolute left-[37.5%] top-[19%] w-[61.6%] motion-safe:animate-float-slow">
        <Image
          src={girl}
          alt="Bạn nữ cầm sách, giơ tay hào hứng trên máy bay giấy"
          sizes="(min-width: 1024px) 415px, 62vw"
          loading="eager"
        />
      </div>
    </div>
  );
}

// Dải mây ngăn phần đầu trang với phần bên dưới
function Clouds() {
  return (
    <svg
      viewBox="0 0 1440 150"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="-mb-px block h-16 w-full sm:h-28"
    >
      <path
        className="fill-card/50"
        d="M0 150V84c40-40 110-44 150-8 30-50 130-62 176-10 44-34 110-26 134 14 40-60 170-70 214-6 40-34 104-30 132 6 44-56 156-60 196-2 40-36 112-34 140 8 36-48 130-54 170-8 40-24 90-22 128 6v66Z"
      />
      <path
        className="fill-card"
        d="M0 150v-34c50-30 110-28 146 2 40-44 140-46 180 0 46-26 104-22 136 8 48-46 158-50 204-2 40-26 100-24 134 4 48-44 150-46 194 0 40-26 106-24 138 4 44-38 128-40 168-2 40-18 96-16 140 8v12Z"
      />
    </svg>
  );
}

function Feature({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-5 rounded-3xl bg-background p-6 sm:p-8">
      {/* Hình minh họa nhỏ cho tính năng */}
      <div
        aria-hidden="true"
        className="flex h-28 flex-col justify-center gap-2 rounded-2xl bg-card px-5 text-sm"
      >
        {children}
      </div>
      <h3
        className="text-xl font-bold text-accent-dark"
      >
        {title}
      </h3>
    </li>
  );
}

const steps = [
  { title: "Đăng ký", text: "Tạo tài khoản học sinh bằng họ tên và email." },
  { title: "Vào lớp", text: "Nhập mã lớp mà giáo viên gửi cho em." },
  { title: "Bắt đầu học", text: "Mở bài được giao, làm bài và luyện nói." },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2 px-5 py-4 max-[359px]:px-3 sm:gap-3 sm:px-8">
        <Logo size={56} />
        <span className="font-bold leading-tight text-accent-dark sm:text-xl">
          Spring English
        </span>
        <nav className="ml-auto flex items-center gap-1 text-sm font-bold sm:gap-3 sm:text-base">
          {/* Ai đang đăng nhập sẵn thì vào thẳng, chưa thì được đưa tới trang đăng nhập */}
          <Link
            href="/student"
            className="whitespace-nowrap rounded-full px-2 py-3 max-[359px]:px-1 text-accent-dark transition-colors hover:bg-card/80 sm:px-5"
          >
            Đăng nhập
          </Link>
          <Link
            href="/student/signup"
            className="whitespace-nowrap rounded-full bg-accent-dark px-4 py-3 max-[359px]:px-3 text-white transition-colors hover:bg-foreground sm:px-6"
          >
            Đăng ký
          </Link>
        </nav>
      </header>

      <main className="flex flex-1 flex-col">
        <section className="overflow-hidden">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-5 pb-4 pt-4 sm:px-8 lg:grid-cols-[5fr_6fr] lg:gap-10 lg:pt-8">
            <h1
              lang="en"
              className="text-[2.3rem] font-bold leading-tight text-accent-dark sm:text-[3.4rem] sm:leading-tight"
            >
              Learning English{" "}
              <span className="block">
                With{" "}
                <span className="relative isolate inline-block whitespace-nowrap">
                  Ms. Lily
                  {/* Nét gạch chân vẽ tay */}
                  <svg
                    viewBox="0 0 200 16"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-3 -z-10 sm:-bottom-4 h-3 w-full fill-none stroke-accent sm:h-4"
                  >
                    <path
                      d="M4 11C50 3 130 2 196 8"
                      strokeWidth="7"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </span>
            </h1>
            <Scene />
          </div>
          <Clouds />
        </section>

        <section className="bg-card pb-16 pt-10 sm:pb-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2
              className="mb-8 max-w-3xl text-balance text-3xl font-bold leading-tight text-accent-dark sm:text-4xl"
            >
              Website tích hợp đầy đủ các tính năng
            </h2>
            <ul className="grid gap-4 md:grid-cols-2">
              <Feature title="Luyện nói bằng video">
                <span className="font-bold">Do you enjoy travelling?</span>
                <span className="flex items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-dark">
                    <svg viewBox="0 0 10 10" className="ml-0.5 size-3 fill-white">
                      <path d="M1 0v10l9-5Z" />
                    </svg>
                  </span>
                  <span className="h-2 flex-1 rounded-full bg-background">
                    <span className="block h-2 w-2/5 rounded-full bg-accent" />
                  </span>
                </span>
              </Feature>
              <Feature title="Bài tập theo từng buổi học">
                <span className="grid grid-cols-3 gap-2 text-center font-bold">
                  <span className="rounded-xl bg-accent-dark py-3 text-white">
                    Pre
                  </span>
                  <span className="rounded-xl bg-background py-3 text-accent-dark">
                    In
                  </span>
                  <span className="rounded-xl bg-background py-3 text-accent-dark">
                    Post
                  </span>
                </span>
              </Feature>
              <Feature title="Thấy rõ mình tiến bộ">
                <span>⭐ Nghe: có tiến bộ rõ, đang ở mức tốt.</span>
                <span className="text-accent-dark">
                  Gợi ý: nghe thêm bài dài hơn.
                </span>
              </Feature>
              <Feature title="Không lo quên bài">
                <span className="font-bold">Bài Pre-class mới: Unit 5</span>
                <span className="font-bold text-red-600">
                  Hạn 21:00 Chủ nhật
                </span>
              </Feature>
            </ul>
          </div>
        </section>

        <section className="py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2
              className="mb-8 text-3xl font-bold leading-tight text-accent-dark sm:text-4xl"
            >
              Bắt đầu trong 3 bước
            </h2>
            <ol className="mb-10 grid gap-8 md:grid-cols-3">
              {steps.map((step, index) => (
                <li key={step.title} className="flex gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-card text-xl font-bold text-accent-dark">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="text-xl font-bold">
                      {step.title}
                    </h3>
                    <p className="text-foreground/80">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <AreaLinks />
          </div>
        </section>
      </main>
    </div>
  );
}
