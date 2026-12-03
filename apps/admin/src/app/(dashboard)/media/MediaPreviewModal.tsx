"use client";

import { useEffect, useState } from "react";
import { Button } from "@noopdaa/ui";
import { formatDateKR, formatFileSize } from "@/lib/utils";
import type { Media } from "@/lib/types";

interface MediaPreviewModalProps {
  /** null이면 닫힌 상태 */
  item: Media | null;
  onClose: () => void;
  onCopy: (url: string) => void;
}

export function MediaPreviewModal({ item, onClose, onCopy }: MediaPreviewModalProps) {
  // 이미지가 로드돼야 알 수 있는 원본 크기. 어느 이미지의 값인지 함께 기억해
  // 다른 이미지를 열었을 때 이전 값이 잠깐 보이지 않게 한다
  const [dimensions, setDimensions] = useState<{
    id: string;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (!item) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);

    // 모달이 열린 동안 뒤 페이지가 스크롤되지 않게 한다
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [item, onClose]);

  if (!item) return null;

  const size = dimensions?.id === item.id ? dimensions : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={item.filename}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />

      <div className="relative flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white shadow-xl dark:bg-gray-800">
        {/* 원본을 그대로 보여준다. next/image는 최적화본을 내려줘 실제 저장 화질과 다르다 */}
        <div className="flex min-h-0 flex-1 items-center justify-center bg-gray-100 dark:bg-gray-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={item.id}
            src={item.url}
            alt={item.filename}
            className="max-h-[75vh] max-w-full object-contain"
            onLoad={(e) =>
              setDimensions({
                id: item.id,
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              })
            }
          />
        </div>

        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
              {item.filename}
            </p>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {[
                size && `${size.width} × ${size.height}`,
                formatFileSize(item.size),
                item.type,
                formatDateKR(item.created_at),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex shrink-0 justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onCopy(item.url)}>
              URL 복사
            </Button>
            <Button variant="primary" size="sm" onClick={onClose}>
              닫기
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
