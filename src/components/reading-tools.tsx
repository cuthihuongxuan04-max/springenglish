"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import SaveWord from "@/components/save-word";
import { baseForms, lookUp, type Entry } from "@/lib/dictionary";
import {
  addMarks,
  findMark,
  markColors,
  parseMarks,
  type Mark,
} from "@/lib/text-marks";

const DOUBLE_TAP_MS = 400;

type Popup = {
  left: number;
  top?: number;
  bottom?: number;
  // Phần vừa bôi đen, tô màu được
  marks: Mark[];
  // Chỗ đã tô mà em vừa bấm vào
  marked?: Mark;
  word?: string;
  entry?: Entry | null | "loading" | "error";
};

const canHighlight = () => "highlights" in CSS;

// Chữ của đề trong một đoạn, không tính ô trả lời vì chữ trong đó thay đổi
function textNodes(block: Element): Text[] {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest("[data-slot]")) nodes.push(node);
  }
  return nodes;
}

const blocksOf = (root: Element) => [
  ...root.querySelectorAll<HTMLElement>("[data-block]"),
];

function marksIn(root: Element, range: Range): Mark[] {
  const marks: Mark[] = [];
  for (const block of blocksOf(root)) {
    if (!range.intersectsNode(block)) continue;
    let offset = 0;
    for (const node of textNodes(block)) {
      if (range.intersectsNode(node)) {
        const start = node === range.startContainer ? range.startOffset : 0;
        const end = node === range.endContainer ? range.endOffset : node.length;
        marks.push([
          Number(block.dataset.block),
          offset + start,
          offset + end,
          0,
        ]);
      }
      offset += node.length;
    }
  }
  return addMarks([], marks);
}

function rangesOf(root: Element, marks: Mark[]): Range[] {
  const ranges: Range[] = [];
  for (const block of blocksOf(root)) {
    const own = marks.filter(
      ([index]) => index === Number(block.dataset.block),
    );
    if (own.length === 0) continue;
    let offset = 0;
    for (const node of textNodes(block)) {
      for (const [, start, end] of own) {
        const from = Math.max(start - offset, 0);
        const to = Math.min(end - offset, node.length);
        if (from >= to) continue;
        const range = document.createRange();
        range.setStart(node, from);
        range.setEnd(node, to);
        ranges.push(range);
      }
      offset += node.length;
    }
  }
  return ranges;
}

function caretAt(x: number, y: number): { node: Text; offset: number } | null {
  let node: Node | undefined;
  let offset = 0;
  if ("caretPositionFromPoint" in document) {
    const position = document.caretPositionFromPoint(x, y);
    node = position?.offsetNode;
    offset = position?.offset ?? 0;
  } else {
    // Safari cũ chỉ có hàm này
    const range = (document as Document).caretRangeFromPoint(x, y);
    node = range?.startContainer;
    offset = range?.startOffset ?? 0;
  }
  return node instanceof Text ? { node, offset } : null;
}

function selectWordAt(x: number, y: number) {
  const caret = caretAt(x, y);
  if (!caret) return;
  const isLetter = (index: number) =>
    /[\p{L}\p{M}'’-]/u.test(caret.node.data[index] ?? "");
  let start = caret.offset;
  let end = caret.offset;
  while (start > 0 && isLetter(start - 1)) start--;
  while (isLetter(end)) end++;
  if (start === end) return;
  getSelection()?.setBaseAndExtent(caret.node, start, caret.node, end);
}

// Bọc quanh đề: nhấn đúp vào một từ để xem nghĩa, bôi đen để tô màu.
// Phần đã tô được giữ trên máy của em.
export default function ReadingTools({
  storageKey,
  assignmentId,
  children,
}: {
  storageKey: string;
  assignmentId: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const lastTap = useRef({ time: 0, x: 0, y: 0 });
  const [marks, setMarks] = useState<Mark[]>([]);
  const [popup, setPopup] = useState<Popup | null>(null);

  useEffect(() => {
    try {
      // Máy chủ không đọc được phần đã tô nên phải thêm sau khi trang đã mở
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMarks(parseMarks(localStorage.getItem(storageKey)));
    } catch {
      // Trình duyệt không cho lưu
    }
  }, [storageKey]);

  // Tô bằng CSS Highlight nên không đụng tới chữ mà React đang quản lý
  useEffect(() => {
    if (!root.current || !canHighlight()) return;
    for (const [color, { name }] of markColors.entries()) {
      const own = marks.filter((mark) => mark[3] === color);
      CSS.highlights.set(name, new Highlight(...rangesOf(root.current, own)));
    }
    return () => {
      for (const { name } of markColors) CSS.highlights.delete(name);
    };
  }, [marks]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dragging = false;

    function showSelection() {
      const selection = getSelection();
      if (!root.current || !selection?.rangeCount || selection.isCollapsed) {
        return;
      }
      const range = selection.getRangeAt(0);
      if (!root.current.contains(range.commonAncestorContainer)) return;
      const text = selection.toString().trim();
      const [form] = baseForms(text);
      // Cụm ngắn như "falls behind" cũng tra được
      const word =
        form && form.split(" ").length <= 4 && /^[a-z' -]+$/.test(form)
          ? form
          : undefined;
      const found = canHighlight() ? marksIn(root.current, range) : [];
      if (!word && found.length === 0) return;
      setPopup({
        ...placeAt(range.getBoundingClientRect()),
        marks: found,
        word,
        entry: word ? "loading" : undefined,
      });
      if (!word) return;
      const show = (entry: Popup["entry"]) =>
        setPopup((current) =>
          current?.word === word ? { ...current, entry } : current,
        );
      lookUp(text).then(show, () => show("error"));
    }
    function wait(ms: number) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!dragging) showSelection();
      }, ms);
    }
    const onSelect = () => wait(250);
    const onDown = (event: PointerEvent) => {
      if (popupRef.current?.contains(event.target as Node)) return;
      dragging = event.pointerType === "mouse";
      setPopup(null);
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      wait(50);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopup(null);
    };
    const onScroll = (event: Event) => {
      if (!popupRef.current?.contains(event.target as Node)) setPopup(null);
    };

    document.addEventListener("selectionchange", onSelect);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    document.addEventListener("keydown", onKey);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onSelect);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  function save(next: Mark[]) {
    setMarks(next);
    setPopup(null);
    getSelection()?.removeAllRanges();
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Không lưu được thì phần tô chỉ mất khi tắt trang
    }
  }

  function handleClick(event: React.MouseEvent) {
    // Bấm vào lựa chọn thì trình duyệt gửi thêm một lần bấm vào ô input ẩn bên trong
    if ((event.target as Element).closest("input, textarea, button")) return;
    const { clientX: x, clientY: y, timeStamp: time } = event;
    const last = lastTap.current;
    lastTap.current = { time, x, y };
    if (
      time - last.time < DOUBLE_TAP_MS &&
      Math.hypot(x - last.x, y - last.y) < 24
    ) {
      selectWordAt(x, y);
      return;
    }
    if (!getSelection()?.isCollapsed) return;
    const caret = caretAt(x, y);
    const block =
      caret?.node.parentElement?.closest<HTMLElement>("[data-block]");
    if (!caret || !block) return;
    const nodes = textNodes(block);
    const index = nodes.indexOf(caret.node);
    if (index < 0) return;
    const at =
      nodes.slice(0, index).reduce((sum, node) => sum + node.length, 0) +
      caret.offset;
    const marked = findMark(marks, Number(block.dataset.block), at);
    if (marked) {
      setPopup({
        ...placeAt(new DOMRect(x, y - 12, 0, 24)),
        // Chọn màu khác thì đổi màu cả chỗ đã tô
        marks: [marked],
        marked,
      });
    }
  }

  const entry = popup?.entry;
  return (
    <div
      ref={root}
      onClick={handleClick}
      className="flex touch-manipulation flex-col gap-3"
    >
      <p className="text-sm text-foreground/70">
        Nhấn đúp vào từ để xem nghĩa, bôi đen chữ để tô màu.
      </p>
      {children}
      {popup && (
        <div
          ref={popupRef}
          role="dialog"
          aria-label={popup.word ? `Nghĩa của ${popup.word}` : "Tô màu"}
          style={{ left: popup.left, top: popup.top, bottom: popup.bottom }}
          // Giữ nguyên phần đang bôi đen khi bấm nút
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => event.stopPropagation()}
          className={`fixed z-30 flex max-h-64 flex-col gap-2 overflow-y-auto rounded-2xl border border-accent-dark/20 bg-card p-3 text-sm leading-6 shadow-xl ${popup.word ? "w-72" : ""}`}
        >
          {popup.word && (
            <div aria-live="polite">
              {entry === "loading" && <p>Đang tra...</p>}
              {entry === "error" && (
                <p className="text-red-600">Mất mạng, thử lại nhé.</p>
              )}
              {entry === null && (
                <p>
                  Chưa có nghĩa của <b>{popup.word}</b>.
                </p>
              )}
              {entry && typeof entry === "object" && (
                <>
                  <p>
                    <b className="text-base text-accent-dark">{entry.word}</b>{" "}
                    {entry.ipa && (
                      <span className="font-ipa text-foreground/70">
                        /{entry.ipa}/
                      </span>
                    )}
                  </p>
                  {entry.meanings.map((meaning) => (
                    <p key={meaning}>{meaning}</p>
                  ))}
                  <SaveWord
                    key={entry.word}
                    entry={entry}
                    assignmentId={assignmentId}
                  />
                </>
              )}
              {entry !== "loading" && (
                <a
                  href={`https://dictionary.cambridge.org/dictionary/english-vietnamese/${encodeURIComponent((entry && typeof entry === "object" ? entry.word : popup.word).replaceAll(" ", "-"))}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent-dark underline"
                >
                  Xem ở Cambridge
                </a>
              )}
            </div>
          )}
          {popup.marks.length > 0 && (
            <div className="flex gap-2">
              {markColors.map(({ name, label, className }, color) => (
                <button
                  key={name}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() =>
                    save(
                      addMarks(
                        marks,
                        popup.marks.map(([block, start, end]) => [
                          block,
                          start,
                          end,
                          color,
                        ]),
                      ),
                    )
                  }
                  className={`size-9 rounded-full border ${className} ${
                    popup.marked?.[3] === color
                      ? "border-2 border-accent-dark"
                      : "border-accent-dark/20"
                  }`}
                />
              ))}
            </div>
          )}
          {popup.marked && (
            <button
              type="button"
              onClick={() =>
                save(marks.filter((mark) => mark !== popup.marked))
              }
              className="rounded-full bg-background px-4 py-1.5 font-medium text-accent-dark"
            >
              Bỏ màu
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Hiện ngay dưới chữ, sát đáy màn hình thì hiện phía trên
function placeAt(rect: DOMRect) {
  const left = Math.max(8, Math.min(rect.left, innerWidth - 300));
  return rect.bottom > innerHeight - 270
    ? { left, bottom: Math.max(8, innerHeight - rect.top + 8) }
    : { left, top: rect.bottom + 8 };
}
