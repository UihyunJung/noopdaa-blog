import { NextRequest, NextResponse } from "next/server";
import { makeExcerpt } from "@noopdaa/ui";
import { verifyAutoPostRequest } from "@/lib/auto-post-auth";
import { createServiceClient, getMediaPublicUrlPrefix } from "@/lib/supabase/service";
import { isValidSlug, ensureUniqueSlug } from "@/lib/slug-utils";
import { generateSlug } from "@/lib/utils";

/**
 * 자동 포스팅 API. 주간 클라우드 예약 작업이 호출한다.
 *
 * - GET: 글을 쓰기 전에 참고할 카테고리 목록과 최근 글 제목
 * - POST: 초안 등록. **상태는 항상 draft**이고 발행은 사람이 admin에서 한다
 *
 * 쿠키 세션 대신 AUTO_POST_SECRET 토큰으로 인증하고, 쓰기는 service role 키로 한다.
 */
export const dynamic = "force-dynamic";

const TITLE_MAX = 200;
const CONTENT_MIN = 500;
const CONTENT_MAX = 50000;
const EXCERPT_MAX = 300;
const META_DESCRIPTION_MAX = 200;
const TAGS_MAX = 8;
const TAG_NAME_MAX = 30;
const RECENT_POSTS = 30;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function optionalText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** 본문에 들어 있는 이미지 URL 목록 (마크다운 `![]()`과 HTML `<img src>`) */
function extractImageUrls(markdown: string): string[] {
  const urls: string[] = [];
  for (const [, url] of markdown.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)) {
    if (url) urls.push(url);
  }
  for (const [, url] of markdown.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)) {
    if (url) urls.push(url);
  }
  return urls;
}

export async function GET(request: NextRequest) {
  const denied = verifyAutoPostRequest(request);
  if (denied) return denied;

  try {
    const supabase = createServiceClient();

    const [categories, posts] = await Promise.all([
      supabase.from("categories").select("name, slug, description").order("name"),
      // 초안까지 포함한다. 지난주에 쓴 초안과 같은 주제를 다시 고르지 않게 하려는 것
      supabase
        .from("posts")
        .select("title, status, created_at")
        .order("created_at", { ascending: false })
        .limit(RECENT_POSTS),
    ]);

    if (categories.error || posts.error) {
      console.error("[auto-post] 조회 실패:", categories.error ?? posts.error);
      return NextResponse.json({ error: "조회에 실패했습니다." }, { status: 500 });
    }

    return NextResponse.json({
      categories: categories.data,
      recent_posts: posts.data,
    });
  } catch (error) {
    console.error("[auto-post] 조회 오류:", error);
    return NextResponse.json({ error: "조회에 실패했습니다." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = verifyAutoPostRequest(request);
  if (denied) return denied;

  const authorId = process.env.AUTO_POST_AUTHOR_ID;
  if (!authorId || !UUID_RE.test(authorId)) {
    console.error("[auto-post] AUTO_POST_AUTHOR_ID가 설정되지 않았거나 UUID가 아닙니다");
    return NextResponse.json({ error: "not configured" }, { status: 500 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return badRequest("JSON 객체가 필요합니다.");
    }
    body = parsed;
  } catch {
    return badRequest("JSON 형식이 올바르지 않습니다.");
  }

  // ── 입력 검증 ──
  const title = optionalText(body.title, TITLE_MAX + 1);
  if (!title || title.length > TITLE_MAX) {
    return badRequest(`title은 1~${TITLE_MAX}자여야 합니다.`);
  }

  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (content.length < CONTENT_MIN || content.length > CONTENT_MAX) {
    return badRequest(`content는 ${CONTENT_MIN}~${CONTENT_MAX}자여야 합니다.`);
  }

  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (!isValidSlug(slug)) {
    return badRequest("slug는 소문자 영숫자와 하이픈으로 된 2~100자여야 합니다.");
  }

  // 이미지는 자체 스토리지에 올린 것만 받는다 (/api/auto-post/images로 만든 것).
  // 외부 이미지를 그대로 끌어오면 저작권 문제가 생기고 링크가 깨진다
  const mediaPrefix = getMediaPublicUrlPrefix();

  const thumbnailUrl = optionalText(body.thumbnail_url, 1000);
  if (thumbnailUrl && !thumbnailUrl.startsWith(mediaPrefix)) {
    return badRequest("thumbnail_url은 /api/auto-post/images가 돌려준 URL이어야 합니다.");
  }

  // 참조형 이미지(![설명][ref])는 URL이 본문 다른 곳에 있어 위 검사를 비켜 가므로 받지 않는다
  if (/!\[[^\]]*\]\s*\[/.test(content)) {
    return badRequest("본문 이미지는 ![설명](URL) 형식으로만 쓸 수 있습니다.");
  }

  const externalImage = extractImageUrls(content).find((url) => !url.startsWith(mediaPrefix));
  if (externalImage) {
    return badRequest(
      `본문 이미지는 /api/auto-post/images가 돌려준 URL만 쓸 수 있습니다: ${externalImage.slice(0, 200)}`
    );
  }

  let tagNames: string[] = [];
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || body.tags.some((tag) => typeof tag !== "string")) {
      return badRequest("tags는 문자열 배열이어야 합니다.");
    }
    // 빈 문자열과 대소문자만 다른 중복을 걷어낸다
    const seen = new Set<string>();
    for (const raw of body.tags as string[]) {
      const name = raw.trim().slice(0, TAG_NAME_MAX);
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      tagNames.push(name);
    }
    tagNames = tagNames.slice(0, TAGS_MAX);
  }

  const excerpt = optionalText(body.excerpt, EXCERPT_MAX);
  const metaDescription = optionalText(body.meta_description, META_DESCRIPTION_MAX);
  const categorySlug = optionalText(body.category_slug, 100);

  try {
    const supabase = createServiceClient();
    const warnings: string[] = [];

    // 카테고리는 기존 것 중에서만 고른다. 없는 slug면 미분류로 두고 알린다
    let categoryId: string | null = null;
    if (categorySlug) {
      const { data: category, error } = await supabase
        .from("categories")
        .select("id")
        .eq("slug", categorySlug)
        .maybeSingle();
      if (error) {
        console.error("[auto-post] 카테고리 조회 실패:", error.message);
      }
      if (category) {
        categoryId = category.id;
      } else {
        warnings.push(`카테고리 '${categorySlug}'를 찾지 못해 미분류로 등록했습니다.`);
      }
    }

    const finalSlug = await ensureUniqueSlug(supabase, slug);

    // PostEditor의 handleSubmit과 같은 규칙으로 채운다
    const { data: post, error: insertError } = await supabase
      .from("posts")
      .insert({
        title,
        slug: finalSlug,
        content,
        excerpt: excerpt || makeExcerpt(content, 200),
        thumbnail_url: thumbnailUrl || null,
        category_id: categoryId,
        author_id: authorId,
        // 요청에 무엇이 오든 초안으로만 등록한다. 발행은 사람이 검토한 뒤 admin에서 한다
        status: "draft",
        published_at: null,
        meta_title: title,
        meta_description: metaDescription || makeExcerpt(excerpt || content, 160),
      })
      .select("id, slug")
      .single();

    if (insertError || !post) {
      console.error("[auto-post] 포스트 등록 실패:", insertError?.message);
      return NextResponse.json({ error: "포스트 등록에 실패했습니다." }, { status: 500 });
    }

    // 태그: 있으면 연결, 없으면 만들어서 연결. 실패해도 포스트는 남기고 경고만 돌려준다
    if (tagNames.length > 0) {
      const { data: existingTags, error: tagsError } = await supabase
        .from("tags")
        .select("id, name, slug");

      if (tagsError) {
        console.error("[auto-post] 태그 조회 실패:", tagsError.message);
        warnings.push("태그를 연결하지 못했습니다.");
      } else {
        const tagIds = new Set<string>();

        for (const name of tagNames) {
          const tagSlug = generateSlug(name);
          // 이름이 달라도 slug가 같으면(UNIQUE) 같은 태그로 본다
          const found = existingTags.find(
            (tag) => tag.name.toLowerCase() === name.toLowerCase() || tag.slug === tagSlug
          );
          if (found) {
            tagIds.add(found.id);
            continue;
          }

          const { data: created, error: createError } = await supabase
            .from("tags")
            .insert({ name, slug: tagSlug })
            .select("id")
            .single();

          if (createError || !created) {
            console.error("[auto-post] 태그 생성 실패:", name, createError?.message);
            warnings.push(`태그 '${name}'를 만들지 못했습니다.`);
            continue;
          }
          tagIds.add(created.id);
        }

        if (tagIds.size > 0) {
          const { error: linkError } = await supabase
            .from("post_tags")
            .insert([...tagIds].map((tagId) => ({ post_id: post.id, tag_id: tagId })));

          if (linkError) {
            console.error("[auto-post] 태그 연결 실패:", linkError.message);
            warnings.push("태그를 연결하지 못했습니다.");
          }
        }
      }
    }

    return NextResponse.json(
      {
        id: post.id,
        slug: post.slug,
        status: "draft",
        edit_url: `${request.nextUrl.origin}/posts/${post.id}/edit`,
        warnings,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[auto-post] 등록 오류:", error);
    return NextResponse.json({ error: "포스트 등록에 실패했습니다." }, { status: 500 });
  }
}
