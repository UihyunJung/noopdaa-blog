import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    // api/auto-post는 쿠키 세션이 아니라 전용 토큰으로 인증한다 (lib/auto-post-auth.ts).
    // 여기서 빼지 않으면 세션 없는 요청이 /login으로 리다이렉트된다
    "/((?!_next/static|_next/image|favicon.ico|api/auto-post(?:/|$)|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
