import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { parsePage } from "@/components/Pagination";
import { CommentsClient, type CommentWithPost, type CommentsFilter } from "./CommentsClient";

interface CommentsPageProps {
  searchParams: Promise<{ filter?: string; page?: string }>;
}

const VALID_FILTERS: CommentsFilter[] = ["all", "pending", "approved"];
const PER_PAGE = 20;

export default async function CommentsPage({ searchParams }: CommentsPageProps) {
  const params = await searchParams;
  const filter: CommentsFilter = VALID_FILTERS.includes(params.filter as CommentsFilter)
    ? (params.filter as CommentsFilter)
    : "all";
  const page = parsePage(params.page);

  const supabase = await createServerClient();
  let query = supabase
    .from("comments")
    .select("*, posts(title)", { count: "exact" })
    .order("created_at", { ascending: false });

  if (filter === "pending") {
    query = query.eq("is_approved", false);
  } else if (filter === "approved") {
    query = query.eq("is_approved", true);
  }

  const { data, count } = (await query.range(
    (page - 1) * PER_PAGE,
    page * PER_PAGE - 1
  )) as { data: CommentWithPost[] | null; count: number | null };

  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  // 마지막 페이지의 댓글을 모두 지우면 빈 페이지가 남으므로 마지막 페이지로 보낸다
  if (page > totalPages) {
    const search = new URLSearchParams();
    if (filter !== "all") search.set("filter", filter);
    if (totalPages > 1) search.set("page", String(totalPages));
    const qs = search.toString();
    redirect(qs ? `/comments?${qs}` : "/comments");
  }

  return (
    <CommentsClient
      initialComments={data || []}
      filter={filter}
      page={page}
      totalPages={totalPages}
      total={total}
    />
  );
}
