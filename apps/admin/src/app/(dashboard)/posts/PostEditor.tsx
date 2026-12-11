"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, ConfirmModal, Input, Card, makeExcerpt } from "@noopdaa/ui";
import { createClient } from "@/lib/supabase/client";
import { revalidateBlogAction } from "./actions";
import { MarkdownEditor } from "@/components/editor/MarkdownEditor";
import { TagInput } from "@/components/editor/TagInput";
import { ThumbnailPicker, type ThumbnailData } from "@/components/editor/ThumbnailPicker";
import { generateSlug } from "@/lib/utils";
import { getImageExtension, optimizeImage } from "@/lib/image";
import { isValidSlug, ensureUniqueSlug } from "@/lib/slug-utils";
import type { Post, Category, Tag, Media } from "@/lib/types";

interface PostEditorProps {
  post?: Post;
  categories: Category[];
  tags: Tag[];
  selectedTagNames?: string[];
  /** 미디어 라이브러리 — server page가 prefetch하여 주입 */
  media: Media[];
  /** 돌아갈 목록 주소 (들어올 때 보던 페이지·필터 유지) */
  listHref: string;
}

/** 저장 대상 입력값을 한 문자열로 만든다. 처음 값과 비교해 변경 여부를 판단한다 */
function snapshotOf(fields: {
  title: string;
  content: string;
  excerpt: string;
  slug: string;
  categoryId: string;
  tagNames: string[];
  metaTitle: string;
  metaDescription: string;
  thumbnailData: ThumbnailData | null;
}): string {
  const { thumbnailData, ...rest } = fields;
  return JSON.stringify({
    ...rest,
    // 새로 고른 파일·AI 생성 이미지는 아직 올라가지 않았으므로 항상 변경으로 본다
    thumbnail: !thumbnailData
      ? null
      : thumbnailData.type === "url"
        ? thumbnailData.value
        : "(저장 전 이미지)",
  });
}

export function PostEditor({
  post,
  categories,
  tags,
  selectedTagNames = [],
  media,
  listHref,
}: PostEditorProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [title, setTitle] = useState(post?.title || "");
  const [content, setContent] = useState(post?.content || "");
  const [excerpt, setExcerpt] = useState(post?.excerpt || "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [categoryId, setCategoryId] = useState(post?.category_id || "");
  const [tagNames, setTagNames] = useState<string[]>(selectedTagNames);
  const [status, setStatus] = useState<"draft" | "published">(
    post?.status || "draft"
  );
  const [metaTitle, setMetaTitle] = useState(post?.meta_title || "");
  const [metaDescription, setMetaDescription] = useState(
    post?.meta_description || ""
  );
  const [thumbnailData, setThumbnailData] = useState<ThumbnailData | null>(
    post?.thumbnail_url ? { type: "url", value: post.thumbnail_url } : null
  );
  const [slugSuggestions, setSlugSuggestions] = useState<string[]>([]);
  const [isGeneratingSlug, setIsGeneratingSlug] = useState(false);
  // AI 요약 생성 중인 필드 (동시에 하나만)
  const [generatingSummary, setGeneratingSummary] = useState<
    "excerpt" | "meta" | null
  >(null);

  const [isLeaveConfirmOpen, setIsLeaveConfirmOpen] = useState(false);

  // 기존 태그 이름 목록 (자동완성용)
  const existingTagNames = tags.map((tag) => tag.name);

  // 화면을 열었을 때의 값과 달라졌으면 저장하지 않은 변경이 있는 것이다.
  // 저장에 성공하면 곧바로 목록으로 이동하므로 기준값을 다시 잡을 필요는 없다
  const currentSnapshot = snapshotOf({
    title,
    content,
    excerpt,
    slug,
    categoryId,
    tagNames,
    metaTitle,
    metaDescription,
    thumbnailData,
  });
  const [initialSnapshot] = useState(currentSnapshot);
  const isDirty = currentSnapshot !== initialSnapshot;

  // 새로고침·탭 닫기는 모달로 막을 수 없어 브라우저 기본 경고에 맡긴다
  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const handleBackToList = () => {
    if (isDirty) {
      setIsLeaveConfirmOpen(true);
      return;
    }
    router.push(listHref);
  };

  // AI를 사용하여 slug 제안
  const handleGenerateSlug = async () => {
    if (!title.trim()) {
      toast.error("제목을 먼저 입력해주세요.");
      return;
    }

    if (isGeneratingSlug) return;

    setIsGeneratingSlug(true);
    try {
      const res = await fetch("/api/generate-slug", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "slug 생성에 실패했습니다.");
        return;
      }

      setSlugSuggestions(data.slugs || []);
    } catch (error) {
      console.error("slug 생성 요청 실패:", error);
      toast.error("slug 생성에 실패했습니다.");
    } finally {
      setIsGeneratingSlug(false);
    }
  };

  // AI로 본문을 요약해 요약(excerpt) 또는 메타 설명을 채운다
  const handleGenerateSummary = async (type: "excerpt" | "meta") => {
    if (!content.trim()) {
      toast.error("글 내용을 먼저 작성해주세요.");
      return;
    }

    if (generatingSummary) return;

    setGeneratingSummary(type);
    try {
      const res = await fetch("/api/generate-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, title: title.trim(), content }),
      });

      const data = await res.json();

      if (!res.ok || !data.text) {
        toast.error(data.error || "AI 생성에 실패했습니다.");
        return;
      }

      if (type === "excerpt") {
        setExcerpt(data.text);
      } else {
        setMetaDescription(data.text);
      }
    } catch (error) {
      console.error("요약 생성 요청 실패:", error);
      toast.error("AI 생성에 실패했습니다.");
    } finally {
      setGeneratingSummary(null);
    }
  };

  // 썸네일 업로드 (파일 또는 blob인 경우)
  const uploadThumbnail = async (
    supabase: ReturnType<typeof createClient>,
    data: ThumbnailData
  ): Promise<string | null> => {
    // 이미 등록된 URL이면 그대로 반환
    if (data.type === "url") {
      return data.value;
    }

    // 파일 또는 blob(AI 생성)을 File로 통일
    const source =
      data.type === "file"
        ? data.file
        : data.blob &&
          new File([data.blob], data.filename || "thumbnail.png", {
            type: data.blob.type || "image/png",
          });
    if (!source) return null;

    // 썸네일은 og:image로 그대로 나가므로 WebP가 아닌 JPEG로 변환한다.
    // 변환에 실패하면 원본을 올린다.
    // AI 생성 이미지는 이미 JPEG지만 거의 무압축(약 700KB)이라 다시 인코딩해 줄인다
    const fileToUpload = await optimizeImage(source, {
      format: "jpeg",
      reencode: data.type === "blob",
    }).catch(() => source);

    const fileExt = getImageExtension(fileToUpload);
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;
    const filePath = `uploads/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("media")
      .upload(filePath, fileToUpload);

    if (uploadError) {
      throw new Error("썸네일 업로드에 실패했습니다.");
    }

    const { data: { publicUrl } } = supabase.storage
      .from("media")
      .getPublicUrl(filePath);

    // 미디어 테이블에 등록
    const { error: mediaError } = await supabase.from("media").insert({
      filename: fileToUpload.name,
      url: publicUrl,
      type: fileToUpload.type,
      size: fileToUpload.size,
    });

    if (mediaError) {
      // 파일 업로드는 성공했으므로 썸네일은 그대로 쓰고, 라이브러리 등록 실패만 알린다
      console.error("Media DB insert error:", mediaError);
      toast.error("썸네일을 미디어 라이브러리에 등록하지 못했습니다.");
    }

    return publicUrl;
  };

  const handleSubmit = async (submitStatus: "draft" | "published") => {
    if (isLoading) return;

    if (!title.trim() || !content.trim()) {
      toast.error("제목과 내용을 입력해주세요.");
      return;
    }

    // slug 검증 (비어있지 않으면 draft/published 모두 형식 검증)
    const trimmedSlug = slug.trim();
    if (trimmedSlug && !isValidSlug(trimmedSlug)) {
      toast.error("slug 형식이 올바르지 않습니다. (소문자 영숫자와 하이픈만 허용)");
      return;
    }
    if (submitStatus === "published" && !trimmedSlug) {
      toast.error("발행하려면 slug를 입력해주세요.");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      toast.error("로그인이 필요합니다.");
      setIsLoading(false);
      return;
    }

    // 썸네일 업로드 처리
    let thumbnailUrl: string | null = null;
    if (thumbnailData) {
      try {
        thumbnailUrl = await uploadThumbnail(supabase, thumbnailData);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "썸네일 업로드 실패");
        setIsLoading(false);
        return;
      }
    }

    // slug 유니크성 확인
    let finalSlug: string | null = null;
    if (trimmedSlug) {
      try {
        finalSlug = await ensureUniqueSlug(supabase, trimmedSlug, post?.id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "slug 저장에 실패했습니다.");
        setIsLoading(false);
        return;
      }
    }

    const postData = {
      title,
      slug: finalSlug,
      content,
      // 자동 발췌는 마크다운 기호를 걷어낸 텍스트로 만든다 (목록·메타에 원문 기호가 노출되지 않도록)
      excerpt: excerpt || makeExcerpt(content, 200),
      thumbnail_url: thumbnailUrl,
      category_id: categoryId || null,
      author_id: user.id,
      status: submitStatus,
      meta_title: metaTitle || title,
      // 직접 쓴 발췌에도 마크다운이 섞일 수 있어, 메타 설명으로 넘길 때는 기호를 걷어낸다
      meta_description: metaDescription || makeExcerpt(excerpt || content, 160),
      published_at: submitStatus === "published" ? (post?.published_at || new Date().toISOString()) : null,
    };

    let postId = post?.id;

    if (post) {
      // 작성자 검증: 본인이 작성한 포스트만 수정 가능
      if (post.author_id && post.author_id !== user.id) {
        toast.error("본인이 작성한 포스트만 수정할 수 있습니다.");
        setIsLoading(false);
        return;
      }

      const { error } = await supabase
        .from("posts")
        .update(postData)
        .eq("id", post.id);

      if (error) {
        toast.error("저장에 실패했습니다.");
        setIsLoading(false);
        return;
      }
    } else {
      const { data, error } = await supabase
        .from("posts")
        .insert(postData)
        .select("id")
        .single();

      if (error || !data) {
        toast.error("저장에 실패했습니다.");
        setIsLoading(false);
        return;
      }
      postId = data.id;
    }

    // 태그 처리: 없는 태그는 생성, 있는 태그는 연결
    await supabase.from("post_tags").delete().eq("post_id", postId!);

    if (tagNames.length > 0) {
      const tagIds: string[] = [];

      for (const tagName of tagNames) {
        // 기존 태그 찾기
        const existingTag = tags.find(
          (t) => t.name.toLowerCase() === tagName.toLowerCase()
        );

        if (existingTag) {
          tagIds.push(existingTag.id);
        } else {
          // 새 태그 생성
          const { data: newTag } = await supabase
            .from("tags")
            .insert({ name: tagName, slug: generateSlug(tagName) })
            .select("id")
            .single();

          if (newTag) {
            tagIds.push(newTag.id);
          }
        }
      }

      // 포스트-태그 연결
      if (tagIds.length > 0) {
        await supabase.from("post_tags").insert(
          tagIds.map((tagId) => ({
            post_id: postId!,
            tag_id: tagId,
          }))
        );
      }
    }

    // blog는 저장본으로 응답하므로 저장 직후 비워야 변경이 바로 보인다.
    // 초안 저장도 보낸다 — 발행 글을 초안으로 내린 경우를 따로 가리지 않기 위해
    const revalidated = await revalidateBlogAction();
    if (!revalidated.ok) {
      toast.warning("저장됐지만 블로그 반영이 몇 분 늦을 수 있습니다.");
    }

    // 수정은 들어올 때 보던 목록 위치로, 새 글은 방금 쓴 글이 보이는 첫 페이지로 간다
    router.push(post ? listHref : "/posts");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          {post ? "포스트 수정" : "새 포스트"}
        </h1>
        <Button
          variant="outline"
          size="sm"
          type="button"
          onClick={handleBackToList}
          disabled={isLoading}
          className="shrink-0"
        >
          ← 목록
        </Button>
      </div>

    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Input
          label="제목"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="포스트 제목을 입력하세요"
        />

        <div>
          <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
            Slug
          </label>
          <div className="flex items-center gap-2">
            <Input
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              placeholder="영문 slug (예: my-blog-post)"
              className="flex-1"
            />
            <Button
              variant="outline"
              onClick={handleGenerateSlug}
              isLoading={isGeneratingSlug}
              type="button"
              className="shrink-0"
            >
              AI로 생성
            </Button>
          </div>
          {slugSuggestions.length > 0 && (
            <div className="mt-2 space-y-1.5">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                제안된 slug (클릭하여 선택):
              </p>
              <div className="flex flex-wrap gap-2">
              {slugSuggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSlug(s);
                    setSlugSuggestions([]);
                  }}
                  className="rounded-full bg-primary-50 px-3 py-1 text-sm text-primary-700 transition-colors hover:bg-primary-100 dark:bg-primary-900/30 dark:text-primary-300 dark:hover:bg-primary-900/50"
                >
                  {s}
                </button>
              ))}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
            내용
          </label>
          <MarkdownEditor
            value={content}
            onChange={setContent}
            height={500}
            media={media}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              요약
            </label>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() => handleGenerateSummary("excerpt")}
              isLoading={generatingSummary === "excerpt"}
              disabled={generatingSummary !== null}
            >
              AI 생성
            </Button>
          </div>
          <textarea
            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-900 focus:border-primary-500 focus:outline-hidden focus:ring-2 focus:ring-primary-500/20 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            rows={3}
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            placeholder="포스트 요약 (목록에 표시됩니다)"
          />
        </div>
      </div>

      <div className="space-y-6">
        <Card>
          <h3 className="mb-4 font-semibold text-gray-900 dark:text-white">
            발행
          </h3>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => handleSubmit("draft")}
              isLoading={isLoading}
            >
              임시저장
            </Button>
            <Button
              className="flex-1"
              onClick={() => handleSubmit("published")}
              isLoading={isLoading}
            >
              {post?.status === "published" ? "업데이트" : "발행"}
            </Button>
          </div>
        </Card>

        <Card>
          <h3 className="mb-4 font-semibold text-gray-900 dark:text-white">
            카테고리
          </h3>
          <select
            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-900 focus:border-primary-500 focus:outline-hidden focus:ring-2 focus:ring-primary-500/20 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">카테고리 선택</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Card>

        <Card>
          <h3 className="mb-4 font-semibold text-gray-900 dark:text-white">
            썸네일
          </h3>
          <ThumbnailPicker
            value={thumbnailData}
            onChange={setThumbnailData}
            markdownContent={content}
            media={media}
          />
        </Card>

        <Card>
          <h3 className="mb-4 font-semibold text-gray-900 dark:text-white">
            태그
          </h3>
          <TagInput
            value={tagNames}
            onChange={setTagNames}
            suggestions={existingTagNames}
            placeholder="태그 입력 (Enter로 추가)"
          />
        </Card>

        <Card>
          <h3 className="mb-4 font-semibold text-gray-900 dark:text-white">
            SEO 설정
          </h3>
          <div className="space-y-4">
            <Input
              label="메타 타이틀"
              value={metaTitle}
              onChange={(e) => setMetaTitle(e.target.value)}
              placeholder="검색 결과에 표시될 제목"
            />
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  메타 설명
                </label>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => handleGenerateSummary("meta")}
                  isLoading={generatingSummary === "meta"}
                  disabled={generatingSummary !== null}
                >
                  AI 생성
                </Button>
              </div>
              <textarea
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-900 focus:border-primary-500 focus:outline-hidden focus:ring-2 focus:ring-primary-500/20 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                rows={3}
                value={metaDescription}
                onChange={(e) => setMetaDescription(e.target.value)}
                placeholder="검색 결과에 표시될 설명"
              />
            </div>
          </div>
        </Card>
      </div>
    </div>

      <ConfirmModal
        isOpen={isLeaveConfirmOpen}
        onClose={() => setIsLeaveConfirmOpen(false)}
        onConfirm={() => router.push(listHref)}
        title="목록으로 돌아가기"
        description="저장하지 않은 내용은 사라집니다. 목록으로 돌아가시겠습니까?"
      />
    </div>
  );
}
