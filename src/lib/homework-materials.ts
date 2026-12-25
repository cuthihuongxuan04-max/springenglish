import type { LinkedFile, StoredFile } from "@/lib/homework";
import type { Material } from "@/lib/homework-ai";
import { readDocx } from "@/lib/read-docx";

export class UnreadableFile extends Error {}

// Nội dung các file của một bài để gửi cho AI
export async function readMaterials(
  files: StoredFile[],
  links: Map<string, LinkedFile>,
): Promise<Material[]> {
  return Promise.all(
    files.map(async ({ path, name }): Promise<Material> => {
      const url = links.get(path)?.url;
      if (!url) throw new UnreadableFile(`Không mở được file "${name}".`);
      if (/\.(jpe?g|png|webp|pdf)$/i.test(path)) {
        return { url, pdf: /\.pdf$/i.test(path) };
      }
      if (!/\.docx$/i.test(path)) {
        throw new UnreadableFile(
          `AI không đọc được "${name}". Cần file .docx, PDF hoặc ảnh JPG, PNG.`,
        );
      }
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return { text: await readDocx(await response.arrayBuffer()) };
      } catch {
        throw new UnreadableFile(`Không đọc được file "${name}".`);
      }
    }),
  );
}
