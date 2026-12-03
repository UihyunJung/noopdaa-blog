import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

// Groq API로 프롬프트 생성 (무료)
async function generatePromptFromContent(content: string): Promise<string> {
  const groqApiKey = process.env.GROQ_API_KEY;

  if (!groqApiKey) {
    throw new Error("GROQ_API_KEY가 설정되지 않았습니다.");
  }

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${groqApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      // 추론 모델이라 추론에도 토큰을 쓴다. max_tokens가 작으면 답이 빈 문자열로 온다
      model: "openai/gpt-oss-20b",
      reasoning_effort: "low",
      messages: [
        {
          role: "user",
          content: `다음 블로그 글의 내용을 분석하고, 이 글의 썸네일 이미지로 적합한 이미지 생성 프롬프트를 영어로 작성해주세요.
프롬프트는 간결하고 시각적으로 매력적인 이미지를 생성할 수 있어야 합니다.
텍스트나 글자는 포함하지 마세요. 순수하게 시각적 요소만 포함해주세요.
프롬프트만 출력하세요. 다른 설명은 필요없습니다.

블로그 글 내용:
${content.slice(0, 2000)}`,
        },
      ],
      max_tokens: 1000,
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    // 모델 지원 종료(404) 같은 원인을 서버 로그에서 바로 알 수 있게 남긴다
    console.error("Groq API error:", response.status, await response.text());
    throw new Error("프롬프트 생성에 실패했습니다.");
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content;

  if (!text) {
    throw new Error("프롬프트 생성에 실패했습니다.");
  }

  return text;
}

// Cloudflare Workers AI로 이미지 생성 (무료 플랜: 하루 10,000 Neurons, 초과 시 과금 없이 실패)
// flux-2-klein-4b는 가로형 크기를 지정할 수 있고 로고가 붙지 않는다. 1344x768 한 장에 약 100 Neurons
const IMAGE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const IMAGE_WIDTH = 1344;
const IMAGE_HEIGHT = 768;

async function generateImage(prompt: string): Promise<Buffer> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN이 설정되지 않았습니다.");
  }

  // 이 모델은 JSON이 아니라 multipart 본문만 받는다
  const form = new FormData();
  form.append("prompt", `Blog thumbnail, professional clean design, no text: ${prompt}`);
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
    throw new Error(
      response.status === 429
        ? "오늘의 이미지 생성 한도를 모두 사용했습니다. 내일 다시 시도해주세요."
        : "이미지 생성에 실패했습니다."
    );
  }

  const data = await response.json();
  const image = data.result?.image;

  if (typeof image !== "string" || !image) {
    console.error("Cloudflare AI error: 응답에 이미지가 없습니다.", data.errors);
    throw new Error("이미지 생성에 실패했습니다.");
  }

  // base64 JPEG
  return Buffer.from(image, "base64");
}

export async function POST(request: NextRequest) {
  try {
    const { content } = await request.json();

    if (!content || typeof content !== "string") {
      return NextResponse.json(
        { error: "글 내용이 필요합니다." },
        { status: 400 }
      );
    }

    // 인증 확인
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "인증이 필요합니다." },
        { status: 401 }
      );
    }

    // 1. 콘텐츠에서 이미지 프롬프트 생성
    const imagePrompt = await generatePromptFromContent(content);

    // 2. 이미지 생성 (저장하지 않고 바로 반환)
    const imageBuffer = await generateImage(imagePrompt);

    // 이미지를 blob으로 반환 (저장은 포스트 저장 시 처리)
    return new NextResponse(new Uint8Array(imageBuffer), {
      headers: {
        "Content-Type": "image/jpeg",
        "X-Image-Prompt": encodeURIComponent(imagePrompt),
      },
    });
  } catch (error) {
    console.error("Thumbnail generation error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "이미지 생성 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
