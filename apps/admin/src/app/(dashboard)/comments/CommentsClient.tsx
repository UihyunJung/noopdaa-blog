"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card, ConfirmModal } from "@noopdaa/ui";
import type { Comment, Post } from "@/lib/types";
import { Pagination } from "@/components/Pagination";
import { approveComment, deleteComment, deleteComments } from "./actions";

export type CommentWithPost = Comment & { posts: Pick<Post, "title"> | null };
export type CommentsFilter = "all" | "pending" | "approved";

interface CommentsClientProps {
  /** 현재 페이지의 댓글 */
  initialComments: CommentWithPost[];
  filter: CommentsFilter;
  page: number;
  totalPages: number;
  /** 현재 필터에 해당하는 전체 댓글 개수 */
  total: number;
}

export function CommentsClient({
  initialComments,
  filter,
  page,
  totalPages,
  total,
}: CommentsClientProps) {
  const router = useRouter();
  const [actionTarget, setActionTarget] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkConfirmOpen, setIsBulkConfirmOpen] = useState(false);
  const [isActionPending, startActionTransition] = useTransition();
  const [isFilterPending, startFilterTransition] = useTransition();

  // 삭제·페이지 이동으로 목록에서 빠진 댓글은 선택에서 제외한다
  const selected = initialComments.filter((comment) => selectedIds.has(comment.id));
  const isAllSelected =
    initialComments.length > 0 && selected.length === initialComments.length;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds(
      isAllSelected ? new Set() : new Set(initialComments.map((comment) => comment.id))
    );
  };

  // 필터를 바꾸면 1페이지부터 다시 본다
  const handleFilterChange = (next: CommentsFilter) => {
    setSelectedIds(new Set());
    startFilterTransition(() => {
      router.push(next === "all" ? "/comments" : `/comments?filter=${next}`);
    });
  };

  const hrefFor = (p: number) => {
    const search = new URLSearchParams();
    if (filter !== "all") search.set("filter", filter);
    if (p > 1) search.set("page", String(p));
    const qs = search.toString();
    return qs ? `/comments?${qs}` : "/comments";
  };

  const handleApprove = (id: string) => {
    setActionTarget(id);
    startActionTransition(async () => {
      const result = await approveComment(id);
      setActionTarget(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("댓글이 승인되었습니다.");
    });
  };

  const handleConfirmDelete = () => {
    if (!confirmTarget) return;
    const id = confirmTarget;
    setActionTarget(id);
    startActionTransition(async () => {
      const result = await deleteComment(id);
      setActionTarget(null);
      setConfirmTarget(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("댓글이 삭제되었습니다.");
    });
  };

  const handleConfirmBulkDelete = () => {
    const ids = selected.map((comment) => comment.id);
    if (ids.length === 0) return;
    startActionTransition(async () => {
      const result = await deleteComments(ids);
      setIsBulkConfirmOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const deleted = result.data?.deleted ?? 0;
      setSelectedIds(new Set());
      if (deleted > 0) {
        toast.success(`${deleted}개 삭제되었습니다.`);
      }
      if (deleted < ids.length) {
        toast.error(`${ids.length - deleted}개는 삭제하지 못했습니다.`);
      }
    });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <h1 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">
        댓글 관리
      </h1>

      <div className="flex flex-wrap gap-2">
        <Button
          variant={filter === "all" ? "primary" : "outline"}
          size="sm"
          onClick={() => handleFilterChange("all")}
          disabled={isFilterPending}
        >
          전체
        </Button>
        <Button
          variant={filter === "pending" ? "primary" : "outline"}
          size="sm"
          onClick={() => handleFilterChange("pending")}
          disabled={isFilterPending}
        >
          대기중
        </Button>
        <Button
          variant={filter === "approved" ? "primary" : "outline"}
          size="sm"
          onClick={() => handleFilterChange("approved")}
          disabled={isFilterPending}
        >
          승인됨
        </Button>
      </div>

      {initialComments.length === 0 ? (
        <Card className="py-12 text-center">
          <p className="text-gray-500 dark:text-gray-400">댓글이 없습니다.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={isAllSelected}
                onChange={toggleSelectAll}
                disabled={isActionPending}
                className="h-4 w-4 rounded-sm border-gray-300 accent-primary-600"
              />
              이 페이지 전체 선택
              <span className="text-gray-500 dark:text-gray-400">
                ({selected.length > 0 ? `${selected.length}개 선택 · ` : ""}전체 {total}개)
              </span>
            </label>
            <Button
              variant="danger"
              size="sm"
              onClick={() => setIsBulkConfirmOpen(true)}
              disabled={selected.length === 0 || isActionPending}
            >
              선택 삭제{selected.length > 0 ? ` (${selected.length})` : ""}
            </Button>
          </div>

          {initialComments.map((comment) => (
            <Card
              key={comment.id}
              className={selectedIds.has(comment.id) ? "ring-2 ring-primary-500" : ""}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <input
                  type="checkbox"
                  checked={selectedIds.has(comment.id)}
                  onChange={() => toggleSelect(comment.id)}
                  disabled={isActionPending}
                  aria-label={`${comment.author_name}의 댓글 선택`}
                  className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded-sm border-gray-300 accent-primary-600"
                />
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900 dark:text-white">
                      {comment.author_name}
                    </span>
                    <span className="text-sm text-gray-500 dark:text-gray-400">
                      {comment.author_email}
                    </span>
                    {!comment.is_approved && (
                      <span className="rounded-full bg-yellow-100 px-2 py-0.5 text-xs text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400">
                        대기중
                      </span>
                    )}
                  </div>
                  <p className="mb-2 break-words text-gray-700 dark:text-gray-300">
                    {comment.content}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
                    <span className="truncate">
                      포스트: {comment.posts?.title || "삭제된 포스트"}
                    </span>
                    <span>
                      {new Date(comment.created_at).toLocaleDateString("ko-KR")}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  {!comment.is_approved && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleApprove(comment.id)}
                      isLoading={actionTarget === comment.id}
                      disabled={isActionPending}
                    >
                      승인
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setConfirmTarget(comment.id)}
                    isLoading={actionTarget === comment.id}
                    disabled={isActionPending}
                  >
                    삭제
                  </Button>
                </div>
              </div>
            </Card>
          ))}

          <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
        </div>
      )}

      <ConfirmModal
        isOpen={confirmTarget !== null}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmDelete}
        title="댓글 삭제"
        description="정말 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다."
        confirmText="삭제"
        variant="danger"
        isLoading={isActionPending}
      />

      <ConfirmModal
        isOpen={isBulkConfirmOpen}
        onClose={() => setIsBulkConfirmOpen(false)}
        onConfirm={handleConfirmBulkDelete}
        title="선택한 댓글 삭제"
        description={`선택한 ${selected.length}개를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`}
        confirmText={`${selected.length}개 삭제`}
        variant="danger"
        isLoading={isActionPending}
      />
    </div>
  );
}
