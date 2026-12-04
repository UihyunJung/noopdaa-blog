/**
 * Cloudflare Workers AI 이미지 생성 (서버 전용).
 *
 * 무료 플랜: 계정 전체 하루 10,000 Neurons, 초과 시 과금 없이 실패한다.
 * flux-2-klein-4b는 가로형 크기를 지정할 수 있고 로고가 붙지 않는다. 1344x768 한 장에 약 100 Neurons
 */
const IMAGE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const IMAGE_WIDTH = 1344;
const IMAGE_HEIGHT = 768;

export type AiImageKind = "thumbnail" | "body";

// 용도별 프롬프트 머리말. 글자가 들어간 이미지는 깨져 보이므로 양쪽 모두 텍스트를 막는다
const PROMPT_PREFIX: Record<AiImageKind, string> = {
  thumbnail: "Blog thumbnail, professional clean design, no text",
  body: "Editorial illustration for a blog article, clean composition, no text",
};

/** 호출한 쪽이 HTTP 상태를 그대로 전달할 수 있게 상태 코드를 함께 담는다 */
export class AiImageError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "AiImageError";
  }
}

/** 프롬프트로 이미지를 그려 JPEG 버퍼로 돌려준다 (거의 무압축, 약 700KB) */
export async function generateImage(
  prompt: string,
  kind: AiImageKind = "thumbnail"
): Promise<Buffer> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    throw new AiImageError(
      "CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN이 설정되지 않았습니다.",
      500
    );
  }

  // 이 모델은 JSON이 아니라 multipart 본문만 받는다
  const form = new FormData();
  form.append("prompt", `${PROMPT_PREFIX[kind]}: ${prompt}`);
  form.append("width", String(IMAGE_WIDTH));
  form.append("height", String(IMAGE_HEIGHT));

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${IMAGE_MODEL}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}` },
      body: form,
    }
  );

  if (!response.ok) {
    console.error("Cloudflare AI error:", response.status, await response.text());
    // 429: 하루 무료 한도 소진 또는 요청 과다
    throw response.status === 429
      ? new AiImageError(
          "오늘의 이미지 생성 한도를 모두 사용했습니다. 내일 다시 시도해주세요.",
          429
        )
      : new AiImageError("이미지 생성에 실패했습니다.", 500);
  }

  const data = await response.json();
  const image = data.result?.image;

  if (typeof image !== "string" || !image) {
    console.error("Cloudflare AI error: 응답에 이미지가 없습니다.", data.errors);
    throw new AiImageError("이미지 생성에 실패했습니다.", 500);
  }

  // base64 JPEG
  return Buffer.from(image, "base64");
}
