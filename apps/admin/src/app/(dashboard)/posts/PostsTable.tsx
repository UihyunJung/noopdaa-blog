"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, ConfirmModal } from "@noopdaa/ui";
import { createClient } from "@/lib/supabase/client";
import { revalidateBlogAction } from "./actions";
import type { Post } from "@/lib/types";

interface PostsTableProps {
  posts: (Post & { categories: { name: string } | null })[];
  /** 목록의 현재 페이지·필터 쿼리 (예: "?page=2"). 편집 링크에 붙여 돌아올 위치를 넘긴다 */
  listQuery: string;
}

export function PostsTable({ posts, listQuery }: PostsTableProps) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("posts").delete().eq("id", id);
      if (error) {
        toast.error("포스트 삭제에 실패했습니다.");
        return;
      }
      toast.success("포스트가 삭제되었습니다.");
      // 삭제한 글이 blog 저장본에 남지 않도록 바로 비운다
      const revalidated = await revalidateBlogAction();
      if (!revalidated.ok) {
        toast.warning("블로그 반영이 몇 분 늦을 수 있습니다.");
      }
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  };

  if (posts.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-800">
        <p className="text-gray-500 dark:text-gray-400">포스트가 없습니다.</p>
      </div>
    );
  }

  return (
    <>
      {/* 모바일 카드 뷰 */}
      <div className="space-y-4 md:hidden">
        {posts.map((post) => (
          <div
            key={post.id}
            className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <Link
                href={`/posts/${post.id}/edit${listQuery}`}
                className="font-medium text-gray-900 hover:text-primary-600 dark:text-white dark:hover:text-primary-400"
              >
                {post.title}
              </Link>
              <span
                className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${
                  post.status === "published"
                    ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                    : "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400"
                }`}
              >
                {post.status === "published" ? "발행됨" : "임시저장"}
              </span>
            </div>
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
              {post.categories?.name && (
                <span>{post.categories.name}</span>
              )}
              <span>조회 {post.view_count.toLocaleString()}</span>
              <span>{new Date(post.created_at).toLocaleDateString("ko-KR")}</span>
            </div>
            <div className="flex gap-2">
              <Link href={`/posts/${post.id}/edit${listQuery}`} className="flex-1">
                <Button variant="outline" size="sm" className="w-full">
                  수정
                </Button>
              </Link>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmTarget(post.id)}
                isLoading={deletingId === post.id}
                disabled={deletingId !== null}
              >
                삭제
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* 데스크톱 테이블 뷰 */}
      <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800 md:block">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                제목
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                카테고리
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                상태
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                조회수
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                작성일
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                액션
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {posts.map((post) => (
              <tr key={post.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
                <td className="whitespace-nowrap px-6 py-4">
                  <Link
                    href={`/posts/${post.id}/edit${listQuery}`}
                    className="font-medium text-gray-900 hover:text-primary-600 dark:text-white dark:hover:text-primary-400"
                  >
                    {post.title}
                  </Link>
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                  {post.categories?.name || "-"}
                </td>
                <td className="whitespace-nowrap px-6 py-4">
                  <span
                    className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${
                      post.status === "published"
                        ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                        : "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400"
                    }`}
                  >
                    {post.status === "published" ? "발행됨" : "임시저장"}
                  </span>
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                  {post.view_count.toLocaleString()}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                  {new Date(post.created_at).toLocaleDateString("ko-KR")}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-right">
                  <div className="flex justify-end gap-2">
                    <Link href={`/posts/${post.id}/edit${listQuery}`}>
                      <Button variant="outline" size="sm">
                        수정
                      </Button>
                    </Link>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setConfirmTarget(post.id)}
                      isLoading={deletingId === post.id}
                      disabled={deletingId !== null}
                    >
                      삭제
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        isOpen={confirmTarget !== null}
        onClose={() => setConfirmTarget(null)}
        onConfirm={async () => {
          if (confirmTarget) {
            await handleDelete(confirmTarget);
            setConfirmTarget(null);
          }
        }}
        title="포스트 삭제"
        description="정말 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다."
        confirmText="삭제"
        variant="danger"
        isLoading={deletingId !== null}
      />
    </>
  );
}
