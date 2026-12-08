import { makeExcerpt } from "@noopdaa/ui";
import { createPublicClient } from "@/lib/supabase/public";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// GET 라우트는 기본이 "매번 실행"이라 주기를 명시해 저장되게 한다.
// 발행 직후 반영은 /api/revalidate가 맡고, 이 값은 안전장치다
export const revalidate = 3600;

export async function GET() {
  const supabase = createPublicClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://localhost:3000";

  // 사이트 설정과 포스트를 병렬로 가져오기
  const [{ data: settings }, { data: posts }] = await Promise.all([
    supabase.from("site_settings").select("site_name, site_description").single(),
    supabase
      .from("posts")
      .select("*")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(20),
  ]);

  const siteName = settings?.site_name || "Noopdaa Blog";
  const siteDescription = settings?.site_description || "Noopdaa Blog";

  const rssItems =
    posts
      ?.map(
        (post) => `
    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(siteUrl)}/posts/${post.slug}</link>
      <guid isPermaLink="false">${escapeXml(siteUrl)}/posts/${encodeURIComponent(post.id)}</guid>
      <description>${escapeXml(makeExcerpt(post.excerpt || post.content, 200))}</description>
      <pubDate>${new Date(post.published_at || post.created_at).toUTCString()}</pubDate>
    </item>`
      )
      .join("") || "";

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(siteName)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(siteDescription)}</description>
    <language>ko</language>
    <atom:link href="${siteUrl}/rss.xml" rel="self" type="application/rss+xml"/>
    ${rssItems}
  </channel>
</rss>`;

  // Cache-Control을 직접 달지 않는다. s-maxage를 넣으면 CDN이 따로 붙들고 있어
  // /api/revalidate로 비워도 최대 1시간 동안 옛 피드가 나간다
  return new Response(rss, {
    headers: {
      "Content-Type": "application/xml",
    },
  });
}
