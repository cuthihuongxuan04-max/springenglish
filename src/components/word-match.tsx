"use client";

import { useEffect, useState } from "react";
import { WordImage } from "@/components/word-images";
import type { ModeProps } from "@/components/word-review";
import { shuffle } from "@/lib/vocab";

const PAIRS = 6;
const WRONG_MS = 500;

type Tile = { id: string; text: string; word: string; meaning: string };

const format = (ms: number) => (ms / 1000).toFixed(1).replace(".", ",");

// Đồng hồ đứng riêng, mỗi lần nhảy số không phải vẽ lại các ô
function Clock({ start }: { start: number }) {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="text-center text-lg font-bold tabular-nums text-accent-dark">
      {format(now - start)} giây
    </p>
  );
}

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
  const [start] = useState(() => performance.now());
  const [time, setTime] = useState<number>();

  function pick(tile: Tile, at: number) {
    if (wrong.length > 0) return;
    if (!picked || picked.id[0] === tile.id[0]) {
      setPicked(picked?.id === tile.id ? undefined : tile);
      return;
    }
    setPicked(undefined);
    // Hai từ cùng nghĩa thì ghép với ô nào cũng đúng
    if (picked.meaning === tile.meaning) {
      const next = [...done, picked.id, tile.id];
      setDone(next);
      if (next.length === tiles.length) setTime(at - start);
      return;
    }
    setWrong([picked.id, tile.id]);
    setTimeout(() => setWrong([]), WRONG_MS);
  }

  if (time !== undefined) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-background px-5 py-10 text-center">
        <p className="text-xl font-semibold text-accent-dark">
          Xong trong {format(time)} giây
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
      <Clock start={start} />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((tile) => (
          <li key={tile.id}>
            <button
              type="button"
              onClick={(event) => pick(tile, event.timeStamp)}
              aria-pressed={picked?.id === tile.id}
              disabled={done.includes(tile.id)}
              className={`flex h-full min-h-24 w-full flex-col items-center justify-center gap-2 rounded-2xl border px-3 py-3 text-center text-sm font-medium transition [overflow-wrap:anywhere] disabled:invisible ${
                wrong.includes(tile.id)
                  ? "border-red-600 bg-red-50 text-red-600"
                  : picked?.id === tile.id
                    ? "border-accent-dark bg-accent-dark text-white"
                    : "border-accent-dark/20 bg-card hover:bg-accent/30"
              }`}
            >
              {tile.id.startsWith("m-") && (
                <WordImage word={tile.word} className="max-h-16" />
              )}
              {tile.text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
