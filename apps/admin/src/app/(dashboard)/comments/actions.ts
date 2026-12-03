"use server";

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { requireAuthAction, type ActionResult } from "@/lib/auth-actions";

export async function approveComment(id: string): Promise<ActionResult> {
  const auth = await requireAuthAction();
  if (!auth.ok) return auth;

  const supabase = await createServerClient();
  const { error } = await supabase
    .from("comments")
    .update({ is_approved: true })
    .eq("id", id);

  if (error) {
    return { ok: false, error: "댓글 승인에 실패했습니다." };
  }

  revalidatePath("/comments");
  return { ok: true };
}

export async function deleteComment(id: string): Promise<ActionResult> {
  const auth = await requireAuthAction();
  if (!auth.ok) return auth;

  const supabase = await createServerClient();
  const { error } = await supabase.from("comments").delete().eq("id", id);

  if (error) {
    return { ok: false, error: "댓글 삭제에 실패했습니다." };
  }

  revalidatePath("/comments");
  return { ok: true };
}

// 한 번에 지울 수 있는 최대 개수 (한 페이지 분량보다 넉넉하게)
const MAX_BULK_DELETE = 100;

/** 선택한 댓글을 한꺼번에 지운다 */
export async function deleteComments(
  ids: string[]
): Promise<ActionResult<{ deleted: number }>> {
  const auth = await requireAuthAction();
  if (!auth.ok) return auth;

  const uniqueIds = [...new Set(ids)].filter((id) => typeof id === "string" && id);
  if (uniqueIds.length === 0) {
    return { ok: false, error: "삭제할 댓글을 선택해주세요." };
  }
  if (uniqueIds.length > MAX_BULK_DELETE) {
    return { ok: false, error: `한 번에 ${MAX_BULK_DELETE}개까지 삭제할 수 있습니다.` };
  }

  const supabase = await createServerClient();
  // 삭제된 행을 돌려받아 실제로 지워진 개수를 센다 (RLS로 막히면 에러 없이 0건이 된다)
  const { data, error } = await supabase
    .from("comments")
    .delete()
    .in("id", uniqueIds)
    .select("id");

  if (error) {
    return { ok: false, error: "댓글 삭제에 실패했습니다." };
  }

  revalidatePath("/comments");
  return { ok: true, data: { deleted: data?.length ?? 0 } };
}
