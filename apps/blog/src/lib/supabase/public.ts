import { createClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";

/**
 * 공개 데이터 조회 전용 클라이언트. anon key만 쓰고 쿠키를 읽지 않는다.
 *
 * 홈·글 상세·layout·sitemap·RSS처럼 ISR로 저장되는 곳은 반드시 이 클라이언트를 쓴다.
 * 쿠키를 읽는 createServerClient()를 한 곳이라도 쓰면 Next.js가 그 페이지를
 * "요청마다 다른 페이지"로 보고 저장을 포기해, revalidate 설정이 조용히 무시된다.
 *
 * 로그인 세션이 필요한 곳(api/auth, api/comments 등)에서는 쓰지 않는다.
 */
export function createPublicClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
