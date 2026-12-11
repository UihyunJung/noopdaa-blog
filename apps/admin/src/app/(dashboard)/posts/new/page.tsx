import { createServerClient } from "@/lib/supabase/server";
import { PostEditor } from "../PostEditor";
import { buildListHref } from "../list-href";

interface NewPostPageProps {
  searchParams: Promise<{ page?: string; status?: string }>;
}

export default async function NewPostPage({ searchParams }: NewPostPageProps) {
  const supabase = await createServerClient();

  const [listParams, { data: categories }, { data: tags }, { data: media }] = await Promise.all([
    searchParams,
    supabase.from("categories").select("*").order("name"),
    supabase.from("tags").select("*").order("name"),
    supabase.from("media").select("*").order("created_at", { ascending: false }),
  ]);

  return (
    <PostEditor
      categories={categories || []}
      tags={tags || []}
      media={media || []}
      listHref={buildListHref(listParams)}
    />
  );
}
