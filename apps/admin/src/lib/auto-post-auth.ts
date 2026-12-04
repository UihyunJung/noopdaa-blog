import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * 자동 포스팅 API(`/api/auto-post*`) 전용 토큰 검증.
 *
 * 이 경로는 proxy의 세션 검사를 건너뛰므로(proxy.ts matcher 참고) 여기가 유일한 관문이다.
 * 통과하면 null, 막아야 하면 그대로 반환할 응답을 돌려준다.
 */
export function verifyAutoPostRequest(request: Request): NextResponse | null {
  // AUTO_POST_SECRET 미설정 시 항상 거부 (fail-closed).
  // 비워둔 채 배포하면 누구나 초안을 등록할 수 있는 엔드포인트가 된다
  const secret = process.env.AUTO_POST_SECRET;
  if (!secret) {
    console.error("[auto-post] AUTO_POST_SECRET이 설정되지 않았습니다");
    return NextResponse.json({ error: "not configured" }, { status: 500 });
  }

  const header = request.headers.get("authorization") ?? "";

  // 길이가 다르면 timingSafeEqual이 예외를 던지므로 해시로 길이를 맞춘 뒤 비교한다
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const received = createHash("sha256").update(header).digest();

  if (!timingSafeEqual(expected, received)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  return null;
}
