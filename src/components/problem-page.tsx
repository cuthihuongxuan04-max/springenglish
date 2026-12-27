import type { ReactNode } from "react";
import { SceneBackground } from "@/components/characters";
import Logo from "@/components/logo";

export const problemButton =
  "rounded-full px-6 py-3 text-sm font-medium border border-accent-dark/30 text-accent-dark";

export default function ProblemPage({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-8">
      <div className="flex w-full max-w-lg flex-col items-center gap-4 rounded-3xl panel px-5 py-10 text-center">
        <Logo size={64} />
        <h1 className="text-xl font-semibold text-accent-dark">{title}</h1>
        <p>{note}</p>
        <div className="flex flex-wrap justify-center gap-3">{children}</div>
      </div>
      <SceneBackground />
    </main>
  );
}
