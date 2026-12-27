// Bài đang làm dở, giữ trên máy của em. Trình duyệt không cho lưu thì em vẫn làm và nộp
// bình thường.

export function readDraft(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function saveDraft(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {}
}
