"use server";

import { requireAuthAction, type ActionResult } from "@/lib/auth-actions";
import { revalidateBlog } from "@/lib/blog-revalidate";

/**
 * 글 저장·삭제 직후 blog 저장본을 비운다.
 *
 * 글 편집기와 목록은 브라우저에서 Supabase로 직접 쓰기 때문에, 토큰이 필요한
 * blog 갱신 호출만 이 서버 액션을 거친다 (토큰을 브라우저에 내보내지 않기 위해).
 */
export async function revalidateBlogAction(): Promise<ActionResult> {
  const auth = await requireAuthAction();
  if (!auth.ok) return auth;

  const ok = await revalidateBlog();
  return ok ? { ok: true } : { ok: false, error: "블로그 갱신 신호를 보내지 못했습니다." };
}
