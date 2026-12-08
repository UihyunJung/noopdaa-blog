import { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";

// sitemap은 요청 시점 API를 쓰지 않으면 빌드 때 한 번 만들고 끝난다.
// 주기를 명시해 두지 않으면 새 글이 다음 배포 전까지 들어가지 않는다.
// 발행 직후 반영은 /api/revalidate가 맡고, 이 값은 그 신호가 실패했을 때의 안전장치다
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createPublicClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://localhost:3000";

  const { data: posts } = await supabase
    .from("posts")
    .select("id, slug, updated_at, published_at, created_at, thumbnail_url")
    .eq("status", "published");

  const postUrls =
    posts?.map((post) => ({
      url: `${siteUrl}/posts/${post.slug}`,
      lastModified: new Date(post.updated_at || post.published_at || post.created_at),
      changeFrequency: "weekly" as const,
      priority: 0.8,
      ...(post.thumbnail_url ? { images: [post.thumbnail_url] } : {}),
    })) || [];

  // 홈과 목록은 글이 바뀔 때만 바뀐다. new Date()를 넣으면 조회할 때마다 "방금 수정됨"이 되어
  // 검색엔진이 lastmod를 믿지 않게 되므로, 가장 최근에 바뀐 글의 날짜를 쓴다
  const latest = postUrls.reduce<Date | null>(
    (max, { lastModified }) => (!max || lastModified > max ? lastModified : max),
    null
  );
  const listLastModified = latest ? { lastModified: latest } : {};

  return [
    {
      url: siteUrl,
      ...listLastModified,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${siteUrl}/posts`,
      ...listLastModified,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...postUrls,
  ];
}
