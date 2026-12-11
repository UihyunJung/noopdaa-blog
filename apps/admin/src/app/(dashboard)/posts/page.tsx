import Link from "next/link";
import { Button } from "@noopdaa/ui";
import { createServerClient } from "@/lib/supabase/server";
import { PostsTable } from "./PostsTable";
import { buildListQuery } from "./list-href";

interface PostsPageProps {
  searchParams: Promise<{ page?: string; status?: string }>;
}

export default async function PostsPage({ searchParams }: PostsPageProps) {
  const params = await searchParams;
  const page = parseInt(params.page || "1");
  const status = params.status || "all";
  const perPage = 10;

  const supabase = await createServerClient();

  let query = supabase
    .from("posts")
    .select("*, categories(name)", { count: "exact" });

  if (status === "draft" || status === "published") {
    query = query.eq("status", status);
  }

  const { data: posts, count } = await query
    .order("created_at", { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);

  const totalPages = Math.ceil((count || 0) / perPage);
  // 편집 화면에서 지금 보던 페이지·필터로 돌아올 수 있게 링크에 실어 보낸다
  const listQuery = buildListQuery(params);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">
          포스트
        </h1>
        <Link href={`/posts/new${listQuery}`}>
          <Button className="w-full sm:w-auto">새 포스트</Button>
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href="/posts?status=all">
          <Button variant={status === "all" ? "primary" : "outline"} size="sm">
            전체
          </Button>
        </Link>
        <Link href="/posts?status=published">
          <Button variant={status === "published" ? "primary" : "outline"} size="sm">
            발행됨
          </Button>
        </Link>
        <Link href="/posts?status=draft">
          <Button variant={status === "draft" ? "primary" : "outline"} size="sm">
            임시저장
          </Button>
        </Link>
      </div>

      <PostsTable posts={posts || []} listQuery={listQuery} />

      {totalPages > 1 && (
        <div className="flex flex-wrap justify-center gap-2">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <Link key={p} href={`/posts?page=${p}&status=${status}`}>
              <Button variant={p === page ? "primary" : "outline"} size="sm">
                {p}
              </Button>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
