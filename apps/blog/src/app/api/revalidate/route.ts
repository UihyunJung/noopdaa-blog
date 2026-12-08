import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";

/**
 * ISR 저장본 즉시 갱신. admin이 글·설정·카테고리·태그를 저장한 직후 호출한다.
 *
 * 홈과 글 상세는 저장본으로 응답하므로(홈 1시간, 글 5분), 이 신호가 없으면
 * 발행·수정한 내용이 그 주기만큼 늦게 보인다. 호출 후 다음 요청에서 새로 만들어진다.
 *
 * 한 글의 변경이 홈 목록, 이웃 글의 이전/다음 링크, sitemap, RSS에 걸쳐 있어
 * 경우를 나누지 않고 사이트 전체를 비운다.
 */
export async function POST(request: Request) {
  // REVALIDATE_SECRET 미설정 시 항상 거부 (fail-closed).
  // 비워둔 채 열어두면 누구나 캐시를 비워 매 요청을 재렌더링시킬 수 있다
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) {
    console.error("[revalidate] REVALIDATE_SECRET이 설정되지 않았습니다");
    return NextResponse.json({ ok: false, error: "not configured" }, { status: 500 });
  }

  // 길이가 다르면 timingSafeEqual이 예외를 던지므로 해시로 길이를 맞춘 뒤 비교한다
  const header = request.headers.get("authorization") ?? "";
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const received = createHash("sha256").update(header).digest();
  if (!timingSafeEqual(expected, received)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  // 루트 layout 아래 모든 페이지 (홈, 글 상세 전체)
  revalidatePath("/", "layout");
  // sitemap·RSS는 layout에 속하지 않는 라우트라 따로 비운다
  revalidatePath("/sitemap.xml");
  revalidatePath("/rss.xml");

  return NextResponse.json({ ok: true });
}
