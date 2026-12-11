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

  // 값을 바꾸면 textarea의 커서가 맨 끝으로 튀므로, 다시 그려진 뒤 원하는 자리로 돌려놓는다
  const moveCaret = (
    textarea: HTMLTextAreaElement,
    position: number,
    focus = false
  ) => {
    requestAnimationFrame(() => {
      // 업로드가 끝났을 때 사용자가 다른 입력란에 있을 수 있어, 포커스는 요청한 경우에만 가져온다
      if (focus) textarea.focus();
      textarea.setSelectionRange(position, position);
    });
  };

  // 본문의 position 자리에 text를 한 줄로 끼워 넣고, 끼워 넣은 내용의 끝 위치를 돌려준다
  const insertAt = useCallback(
    (textarea: HTMLTextAreaElement, position: number, text: string): number => {
      const current = valueRef.current;
      const at = Math.min(Math.max(position, 0), current.length);
      const before = current.slice(0, at);
      const after = current.slice(at);
      // 줄 중간에 커서가 있으면 앞뒤로 줄을 나눠 이미지가 문장에 붙지 않게 한다
      const inserted =
        (before === "" || before.endsWith("\n") ? "" : "\n") +
        text +
        (after === "" || after.startsWith("\n") ? "" : "\n");
      applyChange(before + inserted + after);
      const end = at + inserted.length;
      moveCaret(textarea, end, true);
      return end;
    },
    [applyChange]
  );

  // 본문에서 search를 찾아 replacement로 바꾸고, 바꾼 내용의 끝 위치를 돌려준다 (없으면 -1).
  // 업로드를 기다리는 동안 사용자가 글을 계속 쓸 수 있으므로 커서는 쓰던 자리에 그대로 둔다
  const replaceText = useCallback(
    (textarea: HTMLTextAreaElement, search: string, replacement: string): number => {
      const current = valueRef.current;
      const index = current.indexOf(search);
      if (index === -1) return -1;

      const caret = textarea.selectionStart;
      const searchEnd = index + search.length;
      const end = index + replacement.length;
      applyChange(current.slice(0, index) + replacement + current.slice(searchEnd));

      if (caret <= index) moveCaret(textarea, caret);
      else if (caret >= searchEnd) moveCaret(textarea, caret + end - searchEnd);
      else moveCaret(textarea, end);
      return end;
    },
    [applyChange]
  );

  // 이미지 한 장을 position 자리에 올린다. 다음 이미지를 이어 넣을 위치를 돌려준다
  const handleImageUpload = useCallback(
    async (
      file: File,
      textarea: HTMLTextAreaElement,
      position: number
    ): Promise<number> => {
      const placeholder = `![업로드 중: ${file.name}...](uploading-${Date.now()})`;

      // 커서 위치에 플레이스홀더 삽입
      const placeholderEnd = insertAt(textarea, position, placeholder);

      const result = await uploadImage(file);

      // 플레이스홀더를 실제 이미지로 교체
      if (result) {
        const end = replaceText(
          textarea,
          placeholder,
          `![${file.name}](${result.url})`
        );
        return end === -1 ? placeholderEnd : end;
      }

      // 실패 시 플레이스홀더와 함께 넣은 줄바꿈 하나까지 제거
      for (const target of ["\n" + placeholder, placeholder + "\n", placeholder]) {
        const end = replaceText(textarea, target, "");
        if (end !== -1) return end;
      }
      return position;
    },
    [uploadImage, insertAt, replaceText]
  );

  // 여러 파일 처리 — 커서 위치부터 고른 순서대로 이어 넣는다
  const handleImageFiles = useCallback(
    async (
      files: FileList | File[],
      textarea: HTMLTextAreaElement,
      position: number
    ) => {
      const imageFiles = Array.from(files).filter((f) =>
        f.type.startsWith("image/")
      );

      let next = position;
      for (const file of imageFiles) {
        next = await handleImageUpload(file, textarea, next);
      }
    },
    [handleImageUpload]
  );

  // Paste 핸들러
  const handlePaste = useCallback(
    async (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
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
        const textarea = event.currentTarget;
        await handleImageFiles(imageFiles, textarea, textarea.selectionStart);
      }
    },
    [handleImageFiles]
  );

  // Drop 핸들러
  const handleDrop = useCallback(
    async (event: React.DragEvent<HTMLTextAreaElement>) => {
      const files = event.dataTransfer?.files;
      if (!files) return;

      const imageFiles = Array.from(files).filter((f) =>
        f.type.startsWith("image/")
      );

      if (imageFiles.length > 0) {
        event.preventDefault();
        const textarea = event.currentTarget;
        await handleImageFiles(imageFiles, textarea, textarea.selectionStart);
      }
    },
    [handleImageFiles]
  );

  // 미디어 라이브러리를 연 에디터의 textarea. 창을 여는 동안 포커스는 잃어도 커서 위치는 남아 있다
  const mediaTargetRef = useRef<HTMLTextAreaElement | null>(null);

  // 미디어 라이브러리에서 선택
  const handleMediaLibrarySelect = useCallback(
    (url: string, filename: string) => {
      const imageMarkdown = `![${filename}](${url})`;
      const textarea = mediaTargetRef.current;
      if (!textarea) {
        applyChange(valueRef.current + "\n" + imageMarkdown);
        return;
      }
      insertAt(textarea, textarea.selectionStart, imageMarkdown);
    },
    [applyChange, insertAt]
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
        execute: (state, api) => {
          // 파일 선택 창이 뜨기 전, 버튼을 누른 시점의 커서 위치를 잡아 둔다
          const position = state.selection.start;
          const input = document.createElement("input");
          input.type = "file";
          input.accept = "image/*";
          input.multiple = true;
          input.onchange = async (e) => {
            const files = (e.target as HTMLInputElement).files;
            if (files && files.length > 0) {
              await handleImageFiles(files, api.textArea, position);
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
      execute: (_state, api) => {
        mediaTargetRef.current = api.textArea;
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
