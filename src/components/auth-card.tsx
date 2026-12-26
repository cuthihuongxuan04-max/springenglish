import type { ReactNode } from "react";
import Logo from "@/components/logo";

export default function AuthCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="panel w-full max-w-sm rounded-3xl px-8 py-10">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <Logo size={112} />
          <h1 className="text-xl font-semibold text-accent-dark">{title}</h1>
        </div>
        {children}
      </div>
    </div>
  );
}

export const authButtonClass =
  "rounded-full bg-accent-dark px-5 py-3 text-center text-sm font-medium text-white disabled:opacity-60";
