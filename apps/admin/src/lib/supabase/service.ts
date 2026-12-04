import { createClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";

/**
 * service role 키로 만든 Supabase 클라이언트. **RLS를 전부 우회한다.**
 *
 * 쿠키 세션이 없는 자동 포스팅 API(`app/api/auto-post`)에서만 쓴다.
 * 다른 곳에서는 `createServerClient()`(로그인한 사용자 권한)를 쓸 것.
 * 호출 전에 반드시 `verifyAutoPostRequest()`로 토큰을 검증한다.
 */
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.");
  }

  return createClient<Database>(url, key, {
    // 요청마다 새로 만드는 서버 전용 클라이언트라 세션을 저장·갱신할 필요가 없다
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** 자체 `media` 버킷의 공개 URL 접두사. 자동 포스팅은 이 아래의 이미지만 허용한다 */
export function getMediaPublicUrlPrefix(): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;
}
