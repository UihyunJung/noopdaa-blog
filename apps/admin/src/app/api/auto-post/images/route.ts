import { NextRequest, NextResponse } from "next/server";
import { verifyAutoPostRequest } from "@/lib/auto-post-auth";
import { AiImageError, generateImage, type AiImageKind } from "@/lib/ai-image";
import { compressImage } from "@/lib/server-image";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * 자동 포스팅용 이미지 생성 API.
 *
 * 프롬프트로 이미지를 그리고(Cloudflare Workers AI) 압축해 media 버킷에 올린 뒤 공개 URL을 돌려준다.
 * 돌려준 URL을 POST /api/auto-post의 thumbnail_url이나 본문 `![설명](URL)`에 넣는다.
 */
export const dynamic = "force-dynamic";
// 이미지 생성이 수 초~수십 초 걸린다
export const maxDuration = 60;

const PROMPT_MAX = 1000;

export async function POST(request: NextRequest) {
  const denied = verifyAutoPostRequest(request);
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "JSON 객체가 필요합니다." }, { status: 400 });
    }
    body = parsed;
  } catch {
    return NextResponse.json({ error: "JSON 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > PROMPT_MAX) {
    return NextResponse.json(
      { error: `prompt는 1~${PROMPT_MAX}자여야 합니다.` },
      { status: 400 }
    );
  }

  if (body.kind !== "thumbnail" && body.kind !== "body") {
    return NextResponse.json(
      { error: 'kind는 "thumbnail" 또는 "body"여야 합니다.' },
      { status: 400 }
    );
  }
  const kind: AiImageKind = body.kind;

  try {
    const raw = await generateImage(prompt, kind);

    // 생성 결과가 거의 무압축 JPEG(약 700KB)라 올리기 전에 줄인다.
    // 썸네일은 og:image로 그대로 나가므로 JPEG, 본문 이미지는 WebP
    const image = await compressImage(raw, kind === "thumbnail" ? "jpeg" : "webp");

    const supabase = createServiceClient();
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${image.ext}`;
    const filePath = `uploads/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("media")
      .upload(filePath, image.buffer, { contentType: image.type });

    if (uploadError) {
      console.error("[auto-post] 이미지 업로드 실패:", uploadError.message);
      return NextResponse.json({ error: "이미지 업로드에 실패했습니다." }, { status: 500 });
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("media").getPublicUrl(filePath);

    // 미디어 라이브러리에 등록해야 admin 미디어 화면에서 보이고 지울 수 있다.
    // 파일은 이미 올라갔으므로 등록에 실패해도 URL은 돌려준다
    const { error: mediaError } = await supabase.from("media").insert({
      filename: `auto-${kind}-${fileName}`,
      url: publicUrl,
      type: image.type,
      size: image.buffer.length,
    });

    if (mediaError) {
      console.error("[auto-post] 미디어 등록 실패:", mediaError.message);
    }

    return NextResponse.json(
      { url: publicUrl, type: image.type, size: image.buffer.length },
      { status: 201 }
    );
  } catch (error) {
    console.error("[auto-post] 이미지 생성 오류:", error);
    if (error instanceof AiImageError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "이미지 생성에 실패했습니다." }, { status: 500 });
  }
}
