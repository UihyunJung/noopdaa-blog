export const revalidate = 300;

import { notFound } from "next/navigation";
import nextDynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { makeExcerpt, stripMarkdown } from "@noopdaa/ui";
import { createPublicClient } from "@/lib/supabase/public";
import { formatDateDot } from "@/lib/format";
import { PostNavigation } from "./PostNavigation";
import { Comments } from "./Comments";
import { ShareButtons } from "./ShareButtons";
import { TableOfContents } from "./TableOfContents";
import { PageViewTracker } from "@/components/analytics/PageViewTracker";
import { ViewCount } from "@/components/ViewCount";

const PostContent = nextDynamic(() => import("./PostContent").then((mod) => mod.PostContent), {
  loading: () => (
    <div className="animate-pulse space-y-4">
      <div className="h-4 rounded bg-paper-3" />
      <div className="h-4 w-3/4 rounded bg-paper-3" />
      <div className="h-4 w-1/2 rounded bg-paper-3" />
    </div>
  ),
});
import type { Post, PostWithCategory, Tag } from "@/lib/types";
import { HiOutlineCalendarDays, HiOutlineEye } from "react-icons/hi2";

interface PostPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createPublicClient();

  const { data: post } = await supabase
    .from("posts")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .single() as { data: Post | null };

  if (!post || !post.slug) return { title: "포스트를 찾을 수 없습니다" };

  // 메타 설명·발췌 모두 마크다운 원문이 저장돼 있을 수 있어 (예전 글은 본문 앞부분을 그대로 복사해 넣었다)
  // 어느 쪽을 쓰든 서식을 걷어낸 텍스트로 내보낸다. 직접 쓴 메타 설명은 길이를 자르지 않는다
  const description = post.meta_description
    ? stripMarkdown(post.meta_description)
    : makeExcerpt(post.excerpt || post.content, 160);

  const title = post.meta_title || post.title;
  const image = post.og_image || post.thumbnail_url;

  return {
    title,
    description,
    alternates: {
      canonical: `/posts/${post.slug}`,
    },
    openGraph: {
      title,
      description,
      images: image ? [image] : undefined,
      type: "article",
      publishedTime: post.published_at || undefined,
    },
    // twitter를 지정하지 않으면 layout의 사이트 공통 값(제목·이미지)을 그대로 물려받아
    // X에 공유한 모든 글이 같은 미리보기로 나온다
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export async function generateStaticParams() {
  const supabase = createPublicClient();
  const { data } = await supabase
    .from("posts")
    .select("slug")
    .eq("status", "published");
  return (data ?? [])
    .filter((p) => p.slug)
    .map((p) => ({ slug: p.slug as string }));
}

export default async function PostPage({ params }: PostPageProps) {
  const { slug } = await params;
  const supabase = createPublicClient();

  const { data: post } = await supabase
    .from("posts")
    .select("*, categories(name, slug)")
    .eq("slug", slug)
    .eq("status", "published")
    .single() as { data: PostWithCategory | null };

  if (!post || !post.slug) {
    notFound();
  }

  // 태그, 이전/다음 포스트를 병렬로 가져오기
  // 조회수는 PageViewTracker(클라이언트) → page_views INSERT → DB 트리거로 자동 동기화
  const [
    { data: postTags },
    { data: prevPost },
    { data: nextPost },
  ] = await Promise.all([
    supabase.from("post_tags").select("tags(id, name, slug)").eq("post_id", post.id),
    supabase.from("posts").select("slug, title").eq("status", "published")
      .lt("published_at", post.published_at || post.created_at)
      .order("published_at", { ascending: false }).limit(1).single(),
    supabase.from("posts").select("slug, title").eq("status", "published")
      .gt("published_at", post.published_at || post.created_at)
      .order("published_at", { ascending: true }).limit(1).single(),
  ]);
  const tags = (postTags?.map((pt) => pt.tags).filter(Boolean) || []) as Pick<Tag, "id" | "name" | "slug">[];

  // 목차 존재 여부 확인 (## 또는 ### 헤딩이 있는지)
  const hasTableOfContents = /^#{2,3}\s+.+$/m.test(post.content);

  const dateStr = post.published_at || post.created_at;

  // BlogPosting JSON-LD 스키마 생성
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://localhost:3000";
  const blogPostingSchema = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    datePublished: dateStr,
    dateModified: post.updated_at,
    author: {
      "@type": "Person",
      name: "Noopdaa",
    },
    description: makeExcerpt(post.excerpt || post.content, 160),
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${siteUrl}/posts/${post.slug}`,
    },
    url: `${siteUrl}/posts/${post.slug}`,
    ...(post.thumbnail_url ? { image: post.thumbnail_url } : {}),
  };

  return (
    <article className="min-h-screen">
      <PageViewTracker pageType="post" postId={post.id} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(blogPostingSchema).replace(/</g, "\\u003c"),
        }}
      />

      {/* 제목 영역 — 좌측 정렬, 커버 이미지는 아래에 분리 */}
      <header className="mx-auto max-w-[1000px] px-5 pb-8 pt-10 sm:px-8 sm:pb-10 sm:pt-[72px]">
        <div className="flex max-w-[760px] flex-col gap-4 sm:gap-5">
          {post.categories && (
            <Link
              href={`/posts?category=${post.categories.slug}`}
              className="text-xs font-semibold tracking-wider text-accent hover:underline"
            >
              {post.categories.name}
            </Link>
          )}
          <h1 className="font-serif text-[28px] font-semibold leading-[1.3] tracking-tight text-ink sm:text-[36px] lg:text-[44px] lg:leading-[1.28]">
            {post.title}
          </h1>
          <div className="flex items-center gap-4 text-[13px] text-ink-3">
            <time dateTime={dateStr} className="inline-flex items-center gap-1.5 font-mono">
              <HiOutlineCalendarDays className="h-3.5 w-3.5" />
              {formatDateDot(dateStr)}
            </time>
            <span className="h-[3px] w-[3px] rounded-full bg-ink-3" />
            <span className="inline-flex items-center gap-1.5">
              <HiOutlineEye className="h-3.5 w-3.5" />
              {/* 본문은 ISR 저장본이라 조회수만 브라우저에서 최신 값으로 바꿔 그린다 */}
              <ViewCount postId={post.id} initial={post.view_count} />
            </span>
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px]">
              {tags.map((tag) => (
                <Link
                  key={tag.id}
                  href={`/posts?tag=${encodeURIComponent(tag.name)}`}
                  className="text-ink-2 transition-colors hover:text-accent"
                >
                  #{tag.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* 커버 이미지 */}
      {post.thumbnail_url && (
        <div className="mx-auto max-w-[1000px] px-5 sm:px-8">
          <div className="relative aspect-[21/9] overflow-hidden border border-line bg-paper-3">
            <Image
              src={post.thumbnail_url}
              alt={post.title}
              fill
              priority
              sizes="(max-width: 1000px) 100vw, 936px"
              className="object-cover"
            />
          </div>
        </div>
      )}

      {/* 본문 영역 */}
      <div className="mx-auto max-w-[1000px] px-5 py-10 sm:px-8 sm:py-14">
        <div className={hasTableOfContents ? "grid gap-12 lg:grid-cols-[minmax(0,1fr)_220px] lg:gap-16" : ""}>
          <div className="min-w-0 lg:max-w-[680px]">
            <PostContent content={post.content} />

            <ShareButtons title={post.title} slug={post.slug} />

            <PostNavigation
              prevPost={prevPost as { slug: string; title: string } | null}
              nextPost={nextPost as { slug: string; title: string } | null}
            />

            <Comments postId={post.id} />
          </div>

          {/* 목차 — 데스크톱에서만, 헤딩이 있을 때만 */}
          {hasTableOfContents && (
            <aside className="hidden lg:block">
              <div className="sticky top-[88px]">
                <TableOfContents content={post.content} />
              </div>
            </aside>
          )}
        </div>
      </div>
    </article>
  );
}
