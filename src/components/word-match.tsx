"use client";

import { useEffect, useRef, useState } from "react";
import type { ModeProps } from "@/components/word-review";
import { shuffle, speak } from "@/lib/vocab";

const PAIRS = 6;
const WRONG_MS = 500;

type Tile = { id: string; text: string; word: string; meaning: string };

// Trò ghép từ với nghĩa có tính giờ. Đoán mò cũng ghép được nên không tính vào lịch ôn.
export default function WordMatch({ words, onRestart }: ModeProps) {
  const [tiles] = useState<Tile[]>(() =>
    shuffle(
      shuffle(words)
        .slice(0, PAIRS)
        .flatMap(({ word, meaning }) => [
          { id: `w-${word}`, text: word, word, meaning },
          { id: `m-${word}`, text: meaning, word, meaning },
        ]),
    ),
  );
  const [done, setDone] = useState<string[]>([]);
  const [picked, setPicked] = useState<Tile>();
  const [wrong, setWrong] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(0);
  const start = useRef(0);
  const finished = done.length === tiles.length;

  useEffect(() => {
    if (finished) return;
    start.current ||= Date.now();
    const timer = setInterval(
      () => setSeconds((Date.now() - start.current) / 1000),
      100,
    );
    return () => clearInterval(timer);
  }, [finished]);

  function pick(tile: Tile) {
    if (wrong.length > 0) return;
    if (tile.id.startsWith("w-")) speak(tile.word);
    if (!picked || picked.id[0] === tile.id[0]) {
      setPicked(picked?.id === tile.id ? undefined : tile);
      return;
    }
    setPicked(undefined);
    // Hai từ cùng nghĩa thì ghép với ô nào cũng đúng
    if (picked.meaning === tile.meaning) {
      setDone([...done, picked.id, tile.id]);
      return;
    }
    setWrong([picked.id, tile.id]);
    setTimeout(() => setWrong([]), WRONG_MS);
  }

  const time = seconds.toFixed(1).replace(".", ",");
  if (finished) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-background px-5 py-10 text-center">
        <p className="text-xl font-semibold text-accent-dark">
          Xong trong {time} giây
        </p>
        <button
          type="button"
          onClick={() => onRestart(words)}
          className="rounded-full bg-accent-dark px-5 py-3 text-sm font-medium text-white"
        >
          Chơi lại
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-center text-lg font-bold tabular-nums text-accent-dark">
        {time} giây
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <li key={tile.id}>
            <button
              type="button"
              onClick={() => pick(tile)}
              aria-pressed={picked?.id === tile.id}
              disabled={done.includes(tile.id)}
              className={`flex h-full min-h-24 w-full items-center justify-center rounded-2xl border px-3 py-3 text-center text-sm font-medium transition [overflow-wrap:anywhere] disabled:invisible ${
                wrong.includes(tile.id)
                  ? "border-red-600 bg-red-50 text-red-600"
                  : picked?.id === tile.id
                    ? "border-accent-dark bg-accent-dark text-white"
                    : "border-accent-dark/20 bg-card hover:bg-accent/30"
              }`}
            >
              {tile.text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
