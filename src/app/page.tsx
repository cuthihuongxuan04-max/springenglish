export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-6 py-16">
      <svg
        className="pointer-events-none absolute -left-6 -top-6 h-24 w-24 text-accent/30 sm:h-32 sm:w-32"
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M10 90C10 50 40 15 90 10C85 55 55 85 10 90Z"
          fill="currentColor"
        />
      </svg>
      <svg
        className="pointer-events-none absolute -bottom-8 -right-8 h-28 w-28 text-accent/20 sm:h-40 sm:w-40"
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M10 90C10 50 40 15 90 10C85 55 55 85 10 90Z"
          fill="currentColor"
        />
      </svg>

      <main className="flex w-full max-w-md flex-col items-center gap-6 rounded-3xl bg-card px-8 py-12 text-center shadow-sm">
        <svg
          className="h-14 w-14 text-accent-dark"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 21C12 21 4 16.5 4 10C4 6.13401 7.13401 3 11 3C11 3 12 3 12 5C12 3 13 3 13 3C16.866 3 20 6.13401 20 10C20 16.5 12 21 12 21Z"
            fill="currentColor"
          />
          <path
            d="M12 21V9"
            stroke="var(--background)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>

        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold text-accent-dark sm:text-3xl">
            Spring English
          </h1>
          <p className="text-sm text-foreground/70 sm:text-base">
            Luyện shadowing tiếng Anh mỗi ngày — nghe, nói, và cải thiện phát
            âm cùng giáo viên của bạn.
          </p>
        </div>

        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            disabled
            className="flex-1 rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white opacity-60"
          >
            Đăng nhập (sắp có)
          </button>
          <button
            type="button"
            disabled
            className="flex-1 rounded-full border border-accent-dark/30 px-5 py-3 text-sm font-medium text-accent-dark opacity-60"
          >
            Đăng ký (sắp có)
          </button>
        </div>
      </main>
    </div>
  );
}
