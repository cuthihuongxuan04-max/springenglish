import Link from "next/link";
import ProblemPage, { problemButton } from "@/components/problem-page";

export default function NotFound() {
  return (
    <ProblemPage
      title="Không tìm thấy trang này"
      note="Bài có thể đã bị xóa, hoặc đường link chưa đúng."
    >
      <Link href="/" className={problemButton}>
        Về trang chủ
      </Link>
    </ProblemPage>
  );
}
