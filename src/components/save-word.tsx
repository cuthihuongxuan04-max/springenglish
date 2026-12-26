"use client";

import { useState } from "react";
import type { Entry } from "@/lib/dictionary";
import { createClient } from "@/lib/supabase/client";

const labels = {
  ready: "Lưu vào sổ từ",
  saving: "Đang lưu...",
  saved: "Đã lưu vào sổ từ",
  error: "Chưa lưu được, bấm lại",
};

export default function SaveWord({
  entry,
  assignmentId,
}: {
  entry: Entry;
  // Từ lưu ở đây vào luôn bộ từ mang tên bài này
  assignmentId: string;
}) {
  const [state, setState] = useState<keyof typeof labels>("ready");

  async function save() {
    setState("saving");
    try {
      const { error } = await createClient().rpc("save_word", {
        p_word: entry.word,
        p_ipa: entry.ipa,
        p_meaning: entry.meanings.join("; ").slice(0, 500),
        p_assignment_id: assignmentId,
      });
      setState(error ? "error" : "saved");
    } catch {
      setState("error");
    }
  }

  return (
    <button
      type="button"
      onClick={save}
      disabled={state === "saving" || state === "saved"}
      className="my-1 rounded-full bg-accent-dark px-4 py-1.5 font-medium text-white disabled:opacity-70"
    >
      {labels[state]}
    </button>
  );
}
