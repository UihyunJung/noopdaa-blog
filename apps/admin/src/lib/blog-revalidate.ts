const TIMEOUT_MS = 5000;

/**
 * blog의 ISR 저장본을 비운다 (`POST {BLOG_URL}/api/revalidate`).
 *
 * blog의 홈·글 상세는 저장본으로 응답하므로, blog에 보이는 데이터(글, 블로그 설정,
 * 카테고리, 태그)를 바꾼 직후 이 함수를 불러야 변경이 바로 보인다.
 * 빠뜨리면 글 상세는 최대 5분, 홈·sitemap·RSS는 최대 1시간 늦게 반영된다.
 *
 * 저장 자체는 이미 끝난 뒤에 부르는 것이라 실패해도 예외를 던지지 않는다.
 * 성공 여부만 돌려주고, 호출부는 실패 시 "반영이 늦을 수 있다"고 알리면 된다.
 *
 * 토큰이 필요해 서버 전용이다. 클라이언트 컴포넌트에서는
 * `revalidateBlogAction()` - `@/app/(dashboard)/posts/actions`를 거친다.
 */
export async function revalidateBlog(): Promise<boolean> {
  const blogUrl = process.env.BLOG_URL;
  const secret = process.env.REVALIDATE_SECRET;

  if (!blogUrl || !secret) {
    console.error("[blog-revalidate] BLOG_URL 또는 REVALIDATE_SECRET이 설정되지 않았습니다");
    return false;
  }

  try {
    const res = await fetch(`${blogUrl.replace(/\/+$/, "")}/api/revalidate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!res.ok) {
      console.error(`[blog-revalidate] blog가 ${res.status}로 응답했습니다`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[blog-revalidate] 호출 실패:", err instanceof Error ? err.message : err);
    return false;
  }
}
