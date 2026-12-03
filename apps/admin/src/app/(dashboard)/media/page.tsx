import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { parsePage } from "@/components/Pagination";
import type { Media } from "@/lib/types";
import { MediaClient } from "./MediaClient";

interface MediaPageProps {
  searchParams: Promise<{ page?: string }>;
}

const PER_PAGE = 24;

export default async function MediaPage({ searchParams }: MediaPageProps) {
  const params = await searchParams;
  const page = parsePage(params.page);

  const supabase = await createServerClient();
  const { data, count } = (await supabase
    .from("media")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)) as {
    data: Media[] | null;
    count: number | null;
  };

  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  // 마지막 페이지의 항목을 모두 지우면 빈 페이지가 남으므로 마지막 페이지로 보낸다
  if (page > totalPages) {
    redirect(totalPages === 1 ? "/media" : `/media?page=${totalPages}`);
  }

  return (
    <MediaClient
      initialMedia={data || []}
      page={page}
      totalPages={totalPages}
      total={total}
    />
  );
}
