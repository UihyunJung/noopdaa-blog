/**
 * 업로드 전 이미지 최적화 유틸.
 * Canvas API를 쓰므로 브라우저 전용이다 (서버 코드에서 import 금지).
 */

type OutputFormat = "webp" | "jpeg";

interface OptimizeImageOptions {
  /** 이 폭을 넘으면 비율을 유지하며 축소한다 */
  maxWidth?: number;
  /**
   * 저장 포맷. og:image로 쓰이는 썸네일은 크롤러 호환성 때문에 "jpeg"를 쓴다.
   * "webp"는 결과가 더 크면 원본을 유지하지만, "jpeg"는 항상 JPEG로 변환한다 (GIF·SVG 제외)
   */
  format?: OutputFormat;
  quality?: number;
  /**
   * 이미 목표 포맷이어도 다시 인코딩한다. AI 생성 이미지처럼 거의 무압축으로 오는
   * JPEG를 줄일 때 쓴다. 결과가 더 크면 원본을 유지한다
   */
  reencode?: boolean;
}

const DEFAULT_MAX_WIDTH = 1920;
const DEFAULT_QUALITY = 0.85;

// canvas로 다시 그리면 안 되는 포맷: GIF는 첫 프레임만 남고, SVG는 벡터다
const PASSTHROUGH_TYPES = new Set(["image/gif", "image/svg+xml"]);

const EXTENSIONS: Record<OutputFormat, string> = { webp: "webp", jpeg: "jpg" };

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("이미지를 로드할 수 없습니다."));
    };
    img.src = url;
  });
}

function encode(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

/**
 * 저장 경로에 쓸 확장자. 파일 이름이 아니라 실제 타입(MIME)을 기준으로 한다.
 * 이름에 확장자가 없으면 `name.split(".").pop()`이 이름 전체를 돌려주기 때문이다.
 */
export function getImageExtension(file: File): string {
  const byType = MIME_EXTENSIONS[file.type];
  if (byType) return byType;
  const fromName = /\.([a-z0-9]+)$/i.exec(file.name)?.[1];
  return fromName ? fromName.toLowerCase() : "img";
}

function replaceExtension(name: string, ext: string): string {
  const base = name.replace(/\.[^./\\]+$/, "");
  return `${base || "image"}.${ext}`;
}

/**
 * 이미지를 maxWidth 이하로 줄이고 더 작은 포맷으로 변환한다.
 * 변환할 수 없거나 이득이 없으면 원본 파일을 그대로 돌려준다.
 * 이미지를 디코딩하지 못하면 reject한다.
 */
export async function optimizeImage(
  file: File,
  options: OptimizeImageOptions = {}
): Promise<File> {
  const {
    maxWidth = DEFAULT_MAX_WIDTH,
    format = "webp",
    quality = DEFAULT_QUALITY,
    reencode = false,
  } = options;
  const targetType = `image/${format}`;

  if (!file.type.startsWith("image/") || PASSTHROUGH_TYPES.has(file.type)) {
    return file;
  }

  const img = await loadImage(file);
  const needsResize = img.width > maxWidth;

  // "jpeg"는 호환성 때문에 고르는 포맷이라, 용량이 늘더라도 반드시 JPEG로 맞춘다.
  // "webp"는 용량 절감이 목적이라 이득이 없으면 원본을 유지한다
  const sizeOnly = format === "webp";

  // 이미 목표 포맷이면 재인코딩으로 화질만 잃는다. AVIF는 WebP보다 효율적이라 그대로 둔다
  const alreadyTarget = file.type === targetType;
  if (
    !needsResize &&
    ((alreadyTarget && !reencode) || (sizeOnly && file.type === "image/avif"))
  ) {
    return file;
  }

  const canvas = document.createElement("canvas");
  const ratio = needsResize ? maxWidth / img.width : 1;
  canvas.width = needsResize ? maxWidth : img.width;
  canvas.height = Math.round(img.height * ratio);

  const ctx = canvas.getContext("2d");
  if (!ctx) return file;

  // JPEG는 투명도가 없어 투명 영역이 검게 나온다. 흰 배경을 먼저 칠한다
  if (format === "jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const converted = await encode(canvas, targetType, quality);

  // 지원하지 않는 포맷을 요청하면 브라우저는 에러 없이 PNG를 돌려준다 (구버전 Safari의 WebP).
  // 타입을 확인하지 않으면 확장자와 내용이 어긋난 파일이 올라간다
  if (converted && converted.type === targetType) {
    // 포맷이 같으면 호환성 이유가 없으므로 jpeg 모드에서도 더 작은 쪽을 고른다
    if ((sizeOnly || alreadyTarget) && !needsResize && converted.size >= file.size) {
      return file;
    }
    return new File([converted], replaceExtension(file.name, EXTENSIONS[format]), {
      type: targetType,
      lastModified: Date.now(),
    });
  }

  // 목표 포맷 인코딩 불가: 축소가 필요했다면 원본 포맷으로 축소만 한다
  if (needsResize) {
    const resized = await encode(canvas, file.type, quality);
    if (resized && resized.type === file.type) {
      return new File([resized], file.name, {
        type: file.type,
        lastModified: Date.now(),
      });
    }
  }

  return file;
}
