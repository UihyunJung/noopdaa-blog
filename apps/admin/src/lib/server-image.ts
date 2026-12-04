import sharp from "sharp";

/**
 * 서버에서 이미지를 다시 압축한다 (sharp).
 *
 * 브라우저에서는 `@/lib/image`의 optimizeImage(canvas)를 쓰지만, 자동 포스팅처럼
 * 브라우저를 거치지 않는 경로에서는 canvas가 없어 이 모듈을 쓴다. 규칙은 같다:
 * 1920px 초과분을 줄이고, 썸네일은 JPEG(og:image 호환성), 본문 이미지는 WebP.
 */
type OutputFormat = "jpeg" | "webp";

const MAX_WIDTH = 1920;
const QUALITY = 85;

const FORMATS: Record<OutputFormat, { type: string; ext: string }> = {
  jpeg: { type: "image/jpeg", ext: "jpg" },
  webp: { type: "image/webp", ext: "webp" },
};

export interface CompressedImage {
  buffer: Buffer;
  type: string;
  ext: string;
}

/**
 * JPEG 원본을 목표 포맷으로 압축한다.
 * 압축에 실패하거나, 같은 포맷인데 결과가 더 크면 원본(JPEG)을 그대로 돌려준다.
 */
export async function compressImage(
  source: Buffer,
  format: OutputFormat
): Promise<CompressedImage> {
  const original: CompressedImage = { buffer: source, ...FORMATS.jpeg };

  try {
    const pipeline = sharp(source).resize({ width: MAX_WIDTH, withoutEnlargement: true });
    const buffer =
      format === "jpeg"
        ? await pipeline.jpeg({ quality: QUALITY, mozjpeg: true }).toBuffer()
        : await pipeline.webp({ quality: QUALITY }).toBuffer();

    if (buffer.length >= source.length) return original;
    return { buffer, ...FORMATS[format] };
  } catch (error) {
    console.error("[server-image] 압축 실패, 원본을 사용합니다:", error);
    return original;
  }
}
