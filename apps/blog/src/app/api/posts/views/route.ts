import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createPublicClient } from "@/lib/supabase/public";
import { createRateLimiter } from "@/lib/rate-limit";

// 홈(글 6개)도 요청 한 번으로 끝나므로 페이지 이동마다 1회꼴이다. 분당 60회면 넉넉하다
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

const MAX_IDS = 20;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 조회수는 계속 바뀌는 값이라 어디에도 저장되면 안 된다
const NO_STORE = { "Cache-Control": "no-store" };

/**
 * 조회수 조회. `GET /api/posts/views?ids=<uuid>,<uuid>` → `{ views: { [id]: number } }`
 *
 * 홈과 글 상세는 ISR로 저장되므로 본문에 박힌 조회수는 저장 시점 값에 멈춘다.
 * 브라우저가 이 API로 최신 값을 따로 받아 덮어쓴다 (ViewCount 컴포넌트).
 * 발행된 글만 돌려준다. 형식이 틀리거나 없는 ID는 결과에서 빠진다.
 */
export async function GET(request: Request) {
  const headersList = await headers();
  const forwardedFor = headersList.get("x-forwarded-for");
  const realIP = headersList.get("x-real-ip");
  const ip = forwardedFor?.split(",")[0]?.trim() || realIP || "unknown";

  if (!limiter.check(ip).success) {
    return NextResponse.json({ views: {} }, { status: 429, headers: NO_STORE });
  }

  const raw = new URL(request.url).searchParams.get("ids") ?? "";
  const ids = [...new Set(raw.split(",").map((id) => id.trim()))].filter((id) =>
    UUID_PATTERN.test(id)
  );

  if (ids.length === 0) {
    return NextResponse.json({ views: {} }, { headers: NO_STORE });
  }
  if (ids.length > MAX_IDS) {
    return NextResponse.json(
      { views: {}, error: `한 번에 ${MAX_IDS}개까지 조회할 수 있습니다.` },
      { status: 400, headers: NO_STORE }
    );
  }

  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("posts")
    .select("id, view_count")
    .in("id", ids)
    .eq("status", "published");

  if (error) {
    console.error("[views] 조회수 조회 실패:", error.message);
    return NextResponse.json({ views: {} }, { status: 500, headers: NO_STORE });
  }

  const views: Record<string, number> = {};
  for (const post of data ?? []) {
    views[post.id] = post.view_count;
  }

  return NextResponse.json({ views }, { headers: NO_STORE });
}
