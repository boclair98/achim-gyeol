import Link from "next/link";
import { NotFoundHeader } from "./NotFoundHeader";
import styles from "./not-found.module.css";

export const metadata = { title: "페이지를 찾을 수 없어요 | 아침결", robots: { index: false } };

export default function NotFound() {
  return <div className={styles.page}>
    <NotFoundHeader />
    <main>
      <p>404</p>
      <h1>페이지를 찾을 수 없어요</h1>
      <p>주소를 확인하거나 발행일과 제목으로 기사를 찾아보세요.</p>
      <nav aria-label="뉴스로 돌아가기">
        <Link prefetch={false} href="/archive/">지난 뉴스에서 찾기</Link>
        <Link prefetch={false} href="/">최근 발행본 읽기</Link>
      </nav>
    </main>
  </div>;
}
