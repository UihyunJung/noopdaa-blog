"use client";

import { useState, useRef, useTransition } from "react";
import Image from "next/image";
import { toast } from "sonner";
import { Button, Card, ConfirmModal } from "@noopdaa/ui";
import { formatFileSize } from "@/lib/utils";
import { optimizeImage } from "@/lib/image";
import { Pagination } from "@/components/Pagination";
import type { Media } from "@/lib/types";
import { ImSpinner8 } from "react-icons/im";
import { uploadMedia, deleteMedia, deleteMediaBulk } from "./actions";
import { MediaPreviewModal } from "./MediaPreviewModal";

interface MediaClientProps {
  /** 현재 페이지의 미디어 */
  initialMedia: Media[];
  page: number;
  totalPages: number;
  /** 전체 미디어 개수 */
  total: number;
}

export function MediaClient({ initialMedia, page, totalPages, total }: MediaClientProps) {
  const [confirmTarget, setConfirmTarget] = useState<Media | null>(null);
  const [previewTarget, setPreviewTarget] = useState<Media | null>(null);
  const [actionTargetId, setActionTargetId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkConfirmOpen, setIsBulkConfirmOpen] = useState(false);
  const [isUploadPending, startUploadTransition] = useTransition();
  const [isDeletePending, startDeleteTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 삭제·페이지 이동으로 목록에서 빠진 항목은 선택에서 제외한다
  const selected = initialMedia.filter((item) => selectedIds.has(item.id));
  const isAllSelected = initialMedia.length > 0 && selected.length === initialMedia.length;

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
    setSelectedIds(isAllSelected ? new Set() : new Set(initialMedia.map((item) => item.id)));
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    // input 값을 비우면 FileList도 비워지므로 배열로 복사해 둔다
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    startUploadTransition(async () => {
      // 업로드 전 축소 + WebP 변환. 변환에 실패한 파일은 원본을 보내 서버 검증에 맡긴다
      const optimized = await Promise.all(
        files.map((file) => optimizeImage(file).catch(() => file))
      );
      const formData = new FormData();
      optimized.forEach((file) => formData.append("files", file));

      const result = await uploadMedia(formData);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { uploaded, failed } = result.data!;
      if (uploaded > 0) {
        toast.success(`${uploaded}개 업로드 완료`);
      }
      failed.forEach((name) => toast.error(`${name} 업로드 실패`));
    });
  };

  const handleConfirmDelete = () => {
    if (!confirmTarget) return;
    const target = confirmTarget;
    setActionTargetId(target.id);
    startDeleteTransition(async () => {
      const result = await deleteMedia(target.id);
      setActionTargetId(null);
      setConfirmTarget(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("미디어가 삭제되었습니다.");
    });
  };

  const handleConfirmBulkDelete = () => {
    const ids = selected.map((item) => item.id);
    if (ids.length === 0) return;
    startDeleteTransition(async () => {
      const result = await deleteMediaBulk(ids);
      setIsBulkConfirmOpen(false);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { deleted, failed } = result.data!;
      setSelectedIds(new Set());
      if (deleted > 0) {
        toast.success(`${deleted}개 삭제되었습니다.`);
      }
      if (failed > 0) {
        toast.error(`${failed}개는 삭제하지 못했습니다.`);
      }
    });
  };

  const copyToClipboard = (url: string) => {
    navigator.clipboard.writeText(url);
    toast.success("URL이 복사되었습니다.");
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">
          미디어 관리
        </h1>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleUpload}
            className="hidden"
            id="file-upload"
            disabled={isUploadPending}
          />
          <label
            htmlFor="file-upload"
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2 font-medium text-white transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {isUploadPending ? (
              <ImSpinner8 className="h-5 w-5 animate-spin" />
            ) : null}
            이미지 업로드
          </label>
        </div>
      </div>

      {initialMedia.length === 0 ? (
        <Card className="py-12 text-center">
          <p className="text-gray-500 dark:text-gray-400">
            업로드된 미디어가 없습니다.
          </p>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={isAllSelected}
                onChange={toggleSelectAll}
                disabled={isDeletePending}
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
              disabled={selected.length === 0 || isDeletePending}
            >
              선택 삭제{selected.length > 0 ? ` (${selected.length})` : ""}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {initialMedia.map((item) => {
              const isSelected = selectedIds.has(item.id);
              return (
                <Card
                  key={item.id}
                  className={`group relative overflow-hidden p-0 ${
                    isSelected ? "ring-2 ring-primary-500" : ""
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-gray-100 dark:bg-gray-800">
                    {/* 이미지 영역 전체가 크게 보기 버튼. 복사·삭제 버튼은 그 위에 겹쳐 둔다 */}
                    <button
                      type="button"
                      onClick={() => setPreviewTarget(item)}
                      className="absolute inset-0 cursor-zoom-in"
                      aria-label={`${item.filename} 크게 보기`}
                    >
                      <Image
                        src={item.url}
                        alt={item.filename}
                        fill
                        sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1024px) 25vw, 16vw"
                        className="object-contain"
                      />
                    </button>
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 [&>*]:pointer-events-auto">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyToClipboard(item.url)}
                      >
                        복사
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirmTarget(item)}
                        isLoading={actionTargetId === item.id}
                        disabled={isDeletePending}
                      >
                        삭제
                      </Button>
                    </div>
                    {/* 선택 체크박스: 터치 화면에서도 누를 수 있게 항상 보이고 여백을 넉넉히 둔다 */}
                    <label className="absolute left-0 top-0 z-10 cursor-pointer p-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        disabled={isDeletePending}
                        aria-label={`${item.filename} 선택`}
                        className="block h-5 w-5 rounded-sm border-gray-300 accent-primary-600 shadow-sm"
                      />
                    </label>
                  </div>
                  <div className="p-2 sm:p-3">
                    <p className="truncate text-xs font-medium text-gray-900 dark:text-white sm:text-sm">
                      {item.filename}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {formatFileSize(item.size)}
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            hrefFor={(p) => (p === 1 ? "/media" : `/media?page=${p}`)}
          />
        </>
      )}

      <MediaPreviewModal
        item={previewTarget}
        onClose={() => setPreviewTarget(null)}
        onCopy={copyToClipboard}
      />

      <ConfirmModal
        isOpen={confirmTarget !== null}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmDelete}
        title="미디어 삭제"
        description="정말 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다."
        confirmText="삭제"
        variant="danger"
        isLoading={isDeletePending}
      />

      <ConfirmModal
        isOpen={isBulkConfirmOpen}
        onClose={() => setIsBulkConfirmOpen(false)}
        onConfirm={handleConfirmBulkDelete}
        title="선택한 미디어 삭제"
        description={`선택한 ${selected.length}개를 삭제하시겠습니까? 포스트에서 쓰고 있는 이미지도 함께 지워지며, 되돌릴 수 없습니다.`}
        confirmText={`${selected.length}개 삭제`}
        variant="danger"
        isLoading={isDeletePending}
      />
    </div>
  );
}
