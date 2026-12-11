import { notFound } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { PostEditor } from "../../PostEditor";
import { buildListHref } from "../../list-href";

interface EditPostPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; status?: string }>;
}

export default async function EditPostPage({ params, searchParams }: EditPostPageProps) {
  const { id } = await params;
  const supabase = await createServerClient();

  const [{ data: post }, { data: categories }, { data: tags }, { data: postTags }, { data: media }] =
    await Promise.all([
      supabase.from("posts").select("*").eq("id", id).single(),
      supabase.from("categories").select("*").order("name"),
      supabase.from("tags").select("*").order("name"),
      supabase.from("post_tags").select("tag_id, tags(name)").eq("post_id", id),
      supabase.from("media").select("*").order("created_at", { ascending: false }),
    ]);

  if (!post) {
    notFound();
  }

  // 태그 ID 대신 태그 이름 목록 전달
  const selectedTagNames = (postTags?.map((pt) => (pt.tags as { name: string } | null)?.name).filter(Boolean) || []) as string[];

  return (
    <PostEditor
      post={post}
      categories={categories || []}
      tags={tags || []}
      selectedTagNames={selectedTagNames}
      media={media || []}
      listHref={buildListHref(await searchParams)}
    />
  );
}
