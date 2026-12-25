import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import PageShell from "@/components/page-shell";
import QuestionPractice from "@/components/question-practice";
import SpeakingPractice from "@/components/speaking-practice";
import { requireArea, studentClassPath } from "@/lib/auth";
import { HOMEWORK_BUCKET } from "@/lib/homework";
import {
  feedbackBySentence,
  isQuestionLesson,
  lessonType,
  picturePaths,
  RECORDINGS_BUCKET,
  signPaths,
  videoSource,
  type LessonContent,
  type Recording,
  type SpeakingComment,
  type SpeakingNote,
} from "@/lib/speaking";
import { ideasEnabled } from "@/lib/speaking-ideas";

type LessonDetail = LessonContent & {
  id: string;
  class_id: string;
  title: string;
  due_at: string;
  classes: { name: string; grade: number | null };
  recordings: (Recording & { saved_at: string })[];
  speaking_comments: SpeakingComment[];
  speaking_notes: SpeakingNote[];
};

export default async function StudentLessonPage({
  params,
}: PageProps<"/student/speaking/[id]">) {
  const { id } = await params;
  const { supabase, userId } = await requireArea("student");
  const { data: lesson } = await supabase
    .from("lessons")
    .select(
      "id, class_id, title, due_at, video_id, video_path, sentences, classes(name, grade), recordings(student_id, sentence, path, saved_at), speaking_comments(sentence, comment, rating, redo_due_at, updated_at), speaking_notes(question, notes)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<LessonDetail, { merge: false }>();
  if (!lesson) {
    notFound();
  }
  const studentClass = { id: lesson.class_id, grade: lesson.classes.grade };
  if (studentClass.grade) {
    redirect(studentClassPath(studentClass));
  }
  const [urls, pictures] = await Promise.all([
    signPaths(
      supabase,
      RECORDINGS_BUCKET,
      lesson.recordings.map((item) => item.path),
    ),
    signPaths(supabase, HOMEWORK_BUCKET, picturePaths(lesson)),
  ]);
  const practice = {
    lessonId: lesson.id,
    folder: `${lesson.class_id}/${lesson.id}/${userId}`,
    savedUrls: Object.fromEntries(
      lesson.recordings.map((item) => [
        item.sentence,
        urls.get(item.path) ?? "",
      ]),
    ),
    feedback: feedbackBySentence(lesson.speaking_comments, lesson.recordings),
  };

  return (
    <PageShell
      role="student"
      title={lesson.title}
      back={`/student/speaking?class=${lesson.class_id}&type=${lessonType(lesson)}`}
      subtitle={lesson.classes.name}
      dueAt={lesson.due_at}
      studentClass={studentClass}
    >
      {isQuestionLesson(lesson) ? (
        <QuestionPractice
          {...practice}
          questions={lesson.sentences}
          savedNotes={Object.fromEntries(
            lesson.speaking_notes.map((item) => [item.question, item.notes]),
          )}
          aiIdeas={ideasEnabled()}
          pictureUrls={Object.fromEntries(pictures)}
        />
      ) : (
        <SpeakingPractice
          {...practice}
          video={videoSource(lesson)}
          sentences={lesson.sentences}
        />
      )}
      <Link
        href={`/student/speaking?class=${lesson.class_id}&type=${lessonType(lesson)}`}
        className="mt-6 inline-block text-sm font-medium text-accent-dark"
      >
        Về danh sách bài luyện nói
      </Link>
    </PageShell>
  );
}
