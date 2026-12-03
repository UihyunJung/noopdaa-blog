"use client";

import { useState } from "react";
import Image from "next/image";
import { Button } from "@noopdaa/ui";
import { formatFileSize } from "@/lib/utils";
import type { Media } from "@/lib/types";
import { HiOutlineXMark } from "react-icons/hi2";

interface MediaLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (url: string, filename: string) => void;
  /**
   * 미디어 목록 — 부모 server component(예: posts/new/page.tsx)가 미리 fetch하여
   * props로 주입. 모달은 자체 fetch하지 않음 (useEffect + setState 안티패턴 회피).
   * 신규 업로드 후 갱신은 호출자가 router.refresh()로 처리.
   */
  media: Media[];
}

const PAGE_SIZE = 30;

export function MediaLibraryModal({
  isOpen,
  onClose,
  onSelect,
  media,
}: MediaLibraryModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  // 한 번에 그리는 개수. 미디어가 많아도 창을 열 때 이미지를 전부 불러오지 않게 한다
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const filteredMedia = media.filter((item) =>
    item.filename.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const visibleMedia = filteredMedia.slice(0, visibleCount);
  const remaining = filteredMedia.length - visibleMedia.length;

  const handleSelect = (item: Media) => {
    onSelect(item.url, item.filename);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative z-10 w-full max-w-4xl max-h-[80vh] bg-white dark:bg-gray-800 rounded-xl shadow-2xl flex flex-col mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            미디어 라이브러리
          </h2>
          <button
            onClick={onClose}
            className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <HiOutlineXMark className="w-5 h-5" />
          </button>
        </div>

        {/* Search */}
        <div className="px-6 py-3 border-b border-gray-200 dark:border-gray-700">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="파일명으로 검색..."
            className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-hidden focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {filteredMedia.length === 0 ? (
            <div className="text-center py-12 text-gray-500 dark:text-gray-400">
              {searchQuery ? "검색 결과가 없습니다." : "업로드된 미디어가 없습니다."}
            </div>
          ) : (
            <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {visibleMedia.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleSelect(item)}
                  className="group relative aspect-square rounded-lg overflow-hidden border-2 border-transparent hover:border-primary-500 transition-all focus:outline-hidden focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 dark:focus:ring-offset-gray-800"
                >
                  <Image
                    src={item.url}
                    alt={item.filename}
                    fill
                    className="object-cover"
                    sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1024px) 25vw, 20vw"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-end">
                    <div className="w-full p-2 bg-linear-to-t from-black/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                      <p className="text-xs text-white truncate">{item.filename}</p>
                      <p className="text-xs text-gray-300">{formatFileSize(item.size)}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
          {remaining > 0 && (
            <div className="mt-6 flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                더 보기 ({remaining}개 남음)
              </Button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end px-6 py-4 border-t border-gray-200 dark:border-gray-700">
          <Button variant="outline" onClick={onClose}>
            취소
          </Button>
        </div>
      </div>
    </div>
  );
}
