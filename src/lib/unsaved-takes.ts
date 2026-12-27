// Video vừa quay mà chưa bấm lưu, giữ trên máy của em phòng khi lỡ thoát trang.
// Trình duyệt không cho lưu thì quay và nộp vẫn như thường.

const STORE = "takes";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

type Kept = { take: Blob; at: number };

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("unsaved-takes", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

const keyOf = (folder: string, index: number) => `${folder}/${index}`;

export async function keepTake(folder: string, index: number, take: Blob) {
  const kept: Kept = { take, at: Date.now() };
  await run("readwrite", (store) =>
    store.put(kept, keyOf(folder, index)),
  ).catch(() => {});
}

export async function forgetTake(folder: string, index: number) {
  await run("readwrite", (store) => store.delete(keyOf(folder, index))).catch(
    () => {},
  );
}

// Các bản chưa lưu của một bài, theo số thứ tự câu. Bản quá 7 ngày thì dọn luôn.
export async function findTakes(
  folder: string,
  count: number,
): Promise<Record<number, Blob>> {
  const found: Record<number, Blob> = {};
  try {
    const keys = (await run("readonly", (store) => store.getAllKeys())).map(
      String,
    );
    for (const key of keys) {
      const kept: Kept = await run("readonly", (store) => store.get(key));
      if (Date.now() - kept.at > KEEP_MS) {
        await run("readwrite", (store) => store.delete(key));
        continue;
      }
      const index = Number(key.slice(folder.length + 1));
      if (key === keyOf(folder, index) && index < count) {
        found[index] = kept.take;
      }
    }
  } catch {}
  return found;
}
