"use server";

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { requireAuthAction, type ActionResult } from "@/lib/auth-actions";

// 이미지 전용 allowlist (SVG는 스크립트 포함 가능하므로 제외)
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
]);
const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif"]);

export async function uploadMedia(
  formData: FormData
): Promise<ActionResult<{ uploaded: number; failed: string[] }>> {
  const auth = await requireAuthAction();
  if (!auth.ok) return auth;

  const files = formData.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return { ok: false, error: "업로드할 파일이 없습니다." };
  }

  const supabase = await createServerClient();
  let uploaded = 0;
  const failed: string[] = [];

  for (const file of files) {
    const fileExt = file.name.split(".").pop()?.toLowerCase() ?? "";

    // 서버 측 타입/확장자 검증 (클라이언트 accept 속성은 우회 가능)
    if (!ALLOWED_MIME_TYPES.has(file.type) || !ALLOWED_EXTENSIONS.has(fileExt)) {
      failed.push(file.name);
      continue;
    }

    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;
    const filePath = `uploads/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("media")
      .upload(filePath, file);

    if (uploadError) {
      failed.push(file.name);
      continue;
    }

    const { data: { publicUrl } } = supabase.storage.from("media").getPublicUrl(filePath);

    const { error: insertError } = await supabase.from("media").insert({
      filename: file.name,
      url: publicUrl,
      type: file.type,
      size: file.size,
    });

    if (insertError) {
      // 메타데이터 insert 실패 시 storage 파일도 정리
      await supabase.storage.from("media").remove([filePath]);
      failed.push(file.name);
      continue;
    }

    uploaded++;
  }

  revalidatePath("/media");
  return { ok: true, data: { uploaded, failed } };
}

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

/** 미디어 한 건의 스토리지 파일과 DB 레코드를 지운다. 실패하면 에러 메시지를 돌려준다 */
async function removeMediaItem(
  supabase: ServerClient,
  id: string
): Promise<string | null> {
  // 클라이언트가 보낸 url 대신 DB 레코드 기준으로 storage 경로 결정
  const { data: item } = await supabase
    .from("media")
    .select("url")
    .eq("id", id)
    .maybeSingle();

  if (!item) {
    return "미디어를 찾을 수 없습니다.";
  }

  const filePath = `uploads/${item.url.split("/").pop()}`;
  const { data: removed, error: removeError } = await supabase.storage
    .from("media")
    .remove([filePath]);

  if (removeError) {
    return "스토리지 파일 삭제에 실패했습니다.";
  }

  // remove()는 "권한이 없어 못 지움"과 "파일이 이미 없음" 둘 다 에러 없이 빈 배열을 돌려준다.
  // 전자를 넘기면 DB 레코드만 사라지고 파일이 남고, 후자를 막으면 레코드를 영영 지울 수 없다.
  // public 버킷이라 URL로 파일이 실제로 남아 있는지 확인해 구분한다
  if (!removed || removed.length === 0) {
    const stillExists = await fetch(item.url, { method: "HEAD", cache: "no-store" })
      .then((res) => res.ok)
      .catch(() => true);

    if (stillExists) {
      return "스토리지 파일 삭제에 실패했습니다.";
    }
  }

  const { error } = await supabase.from("media").delete().eq("id", id);

  return error ? "미디어 삭제에 실패했습니다." : null;
}

export async function deleteMedia(id: string): Promise<ActionResult> {
  const auth = await requireAuthAction();
  if (!auth.ok) return auth;

  const supabase = await createServerClient();
  const error = await removeMediaItem(supabase, id);

  if (error) {
    return { ok: false, error };
  }

  revalidatePath("/media");
  return { ok: true };
}

// 한 번에 지울 수 있는 최대 개수 (한 페이지 분량보다 넉넉하게)
const MAX_BULK_DELETE = 100;

/** 선택한 미디어를 한꺼번에 지운다. 일부가 실패해도 나머지는 계속 지운다 */
export async function deleteMediaBulk(
  ids: string[]
): Promise<ActionResult<{ deleted: number; failed: number }>> {
  const auth = await requireAuthAction();
  if (!auth.ok) return auth;

  const uniqueIds = [...new Set(ids)].filter((id) => typeof id === "string" && id);
  if (uniqueIds.length === 0) {
    return { ok: false, error: "삭제할 미디어를 선택해주세요." };
  }
  if (uniqueIds.length > MAX_BULK_DELETE) {
    return { ok: false, error: `한 번에 ${MAX_BULK_DELETE}개까지 삭제할 수 있습니다.` };
  }

  const supabase = await createServerClient();
  let deleted = 0;
  let failed = 0;

  for (const id of uniqueIds) {
    const error = await removeMediaItem(supabase, id);
    if (error) {
      failed++;
    } else {
      deleted++;
    }
  }

  revalidatePath("/media");
  return { ok: true, data: { deleted, failed } };
}
