import { saveRecording } from "@/app/student/speaking/actions";
import {
  RecordingError,
  removeRecording,
  uploadRecording,
} from "@/lib/recorder";

// Tải bản ghi lên, lưu vào bài, rồi dọn bản cũ của câu đó
export async function saveTake(
  lessonId: string,
  folder: string,
  index: number,
  take: Blob
) {
  const path = await uploadRecording(take, folder);
  const result = await saveRecording(lessonId, index, path);
  if (result.error) {
    await removeRecording(path);
    throw new RecordingError(result.error);
  }
  if (result.oldPath) await removeRecording(result.oldPath);
}

export function recordingMessage(problem: unknown) {
  return problem instanceof RecordingError
    ? problem.message
    : "Có lỗi xảy ra, em thử lại nhé.";
}
