"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import type { ICommand } from "@uiw/react-md-editor";
import { useImageUpload } from "@/hooks/useImageUpload";
import type { Media } from "@/lib/types";
import { MediaLibraryModal } from "./MediaLibraryModal";
import { HiOutlinePhoto, HiOutlineSquares2X2 } from "react-icons/hi2";
import { ImSpinner8 } from "react-icons/im";

const MDEditor = dynamic(() => import("@uiw/react-md-editor"), { ssr: false });

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  height?: number;
  /** 미디어 라이브러리에 표시할 목록 — 부모 server page가 prefetch */
  media: Media[];
}

export function MarkdownEditor({
  value,
  onChange,
  height = 500,
  media,
}: MarkdownEditorProps) {
  const [uploadingCount, setUploadingCount] = useState(0);
  const [isMediaLibraryOpen, setIsMediaLibraryOpen] = useState(false);
  // value를 ref에 동기화 — 비동기 콜백(이미지 업로드 완료 후)에서 최신 value 참조용
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  });

  // ref를 즉시 갱신한 뒤 부모에 알린다. 렌더를 기다리면 여러 장을 연달아 올릴 때
  // 다음 파일이 이전 파일의 교체 결과가 반영되기 전 값으로 덮어써서 "업로드 중" 표시가 남는다
  const applyChange = useCallback(
    (next: string) => {
      valueRef.current = next;
      onChange(next);
    },
    [onChange]
  );

  const { uploadImage } = useImageUpload({
    onUploadStart: () => setUploadingCount((c) => c + 1),
    onUploadComplete: () => setUploadingCount((c) => c - 1),
    onUploadError: (error) => {
      setUploadingCount((c) => c - 1);
      toast.error(`업로드 실패: ${error.message}`);
    },
  });

  // 이미지 파일 처리 공통 함수
  const handleImageUpload = useCallback(
    async (file: File) => {
      const placeholder = `![업로드 중: ${file.name}...](uploading-${Date.now()})`;

      // 현재 커서 위치에 플레이스홀더 삽입
      const newValue = valueRef.current + "\n" + placeholder;
      applyChange(newValue);

      const result = await uploadImage(file);

      // 플레이스홀더를 실제 이미지로 교체
      if (result) {
        applyChange(
          valueRef.current.replace(
            placeholder,
            `![${file.name}](${result.url})`
          )
        );
      } else {
        // 실패 시 플레이스홀더 제거
        applyChange(
          valueRef.current
            .replace(placeholder + "\n", "")
            .replace("\n" + placeholder, "")
            .replace(placeholder, "")
        );
      }
    },
    [uploadImage, applyChange]
  );

  // 여러 파일 처리
  const handleImageFiles = useCallback(
    async (files: FileList | File[]) => {
      const imageFiles = Array.from(files).filter((f) =>
        f.type.startsWith("image/")
      );

      for (const file of imageFiles) {
        await handleImageUpload(file);
      }
    },
    [handleImageUpload]
  );

  // Paste 핸들러
  const handlePaste = useCallback(
    async (event: React.ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }

      if (imageFiles.length > 0) {
        event.preventDefault();
        await handleImageFiles(imageFiles);
      }
    },
    [handleImageFiles]
  );

  // Drop 핸들러
  const handleDrop = useCallback(
    async (event: React.DragEvent) => {
      const files = event.dataTransfer?.files;
      if (!files) return;

      const imageFiles = Array.from(files).filter((f) =>
        f.type.startsWith("image/")
      );

      if (imageFiles.length > 0) {
        event.preventDefault();
        await handleImageFiles(imageFiles);
      }
    },
    [handleImageFiles]
  );

  // 미디어 라이브러리에서 선택
  const handleMediaLibrarySelect = useCallback(
    (url: string, filename: string) => {
      const imageMarkdown = `![${filename}](${url})`;
      applyChange(valueRef.current + "\n" + imageMarkdown);
    },
    [applyChange]
  );

  // 기본 이미지 커맨드를 파일 업로드 커맨드로 교체
  // imageUploadCommand를 별도 변수로 분리하면 매 렌더마다 새 객체 생성 → useCallback deps 만족
  // 어려움 → 함수 내부에 inline으로 정의해 deps를 `handleImageFiles`로 단순화.
  const commandsFilter = useCallback(
    (command: ICommand): ICommand => {
      if (command.name !== "image") return command;
      return {
        name: "image-upload",
        keyCommand: "image-upload",
        buttonProps: {
          "aria-label": "이미지 업로드",
          title: "이미지 업로드",
        },
        icon: <HiOutlinePhoto style={{ width: 12, height: 12 }} />,
        execute: () => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = "image/*";
          input.multiple = true;
          input.onchange = async (e) => {
            const files = (e.target as HTMLInputElement).files;
            if (files && files.length > 0) {
              await handleImageFiles(files);
            }
          };
          input.click();
        },
      };
    },
    [handleImageFiles]
  );

  // 미디어 라이브러리 커맨드 — setIsMediaLibraryOpen은 useState setter라 stable
  const extraCommands: ICommand[] = [
    {
      name: "media-library",
      keyCommand: "media-library",
      buttonProps: {
        "aria-label": "미디어 라이브러리",
        title: "미디어 라이브러리에서 선택",
      },
      icon: <HiOutlineSquares2X2 style={{ width: 12, height: 12 }} />,
      execute: () => {
        setIsMediaLibraryOpen(true);
      },
    },
  ];

  return (
    <div className="relative">
      {/* 업로드 중 인디케이터 */}
      {uploadingCount > 0 && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-2 rounded-lg bg-primary-600 px-3 py-1.5 text-sm text-white shadow-lg">
          <ImSpinner8 className="h-4 w-4 animate-spin" />
          이미지 업로드 중... ({uploadingCount})
        </div>
      )}

      {/* Light Mode Editor */}
      <div data-color-mode="light" className="dark:hidden">
        <MDEditor
          value={value}
          onChange={(val) => onChange(val || "")}
          height={height}
          commandsFilter={commandsFilter}
          extraCommands={extraCommands}
          textareaProps={{
            onPaste: handlePaste,
            onDrop: handleDrop,
            onDragOver: (e) => e.preventDefault(),
            placeholder:
              "마크다운을 입력하세요. 이미지는 붙여넣기 또는 드래그하여 업로드할 수 있습니다.",
          }}
        />
      </div>

      {/* Dark Mode Editor */}
      <div data-color-mode="dark" className="hidden dark:block">
        <MDEditor
          value={value}
          onChange={(val) => onChange(val || "")}
          height={height}
          commandsFilter={commandsFilter}
          extraCommands={extraCommands}
          textareaProps={{
            onPaste: handlePaste,
            onDrop: handleDrop,
            onDragOver: (e) => e.preventDefault(),
            placeholder:
              "마크다운을 입력하세요. 이미지는 붙여넣기 또는 드래그하여 업로드할 수 있습니다.",
          }}
        />
      </div>

      {/* 미디어 라이브러리 모달 */}
      <MediaLibraryModal
        isOpen={isMediaLibraryOpen}
        onClose={() => setIsMediaLibraryOpen(false)}
        onSelect={handleMediaLibrarySelect}
        media={media}
      />
    </div>
  );
}
