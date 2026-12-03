# Noopdaa Blog

Turborepo 기반의 모던 블로그 플랫폼입니다.

## 기술 스택

- **프레임워크**: Next.js 16, React 19
- **언어**: TypeScript
- **스타일링**: Tailwind CSS v4 (CSS-first 테마)
- **데이터베이스**: Supabase (PostgreSQL + Auth + Storage)
- **빌드**: Turborepo, pnpm
- **최적화**: React Compiler
- **이메일**: Resend
- **AI**: Google Gemini 2.5 Flash (slug 생성), Groq GPT-OSS 20B + Cloudflare Workers AI FLUX.2 klein (커버 이미지 생성)

## 프로젝트 구조

```
apps/
├── blog/          # 공개 블로그 (포트 3000)
└── admin/         # 관리자 대시보드 (포트 3001)

packages/
├── ui/            # 공유 UI 컴포넌트 (Button, Input, Card, Spinner, LoadingSpinner, ConfirmModal)
├── database/      # Supabase 타입 정의 + 공유 타입 별칭
└── config/        # 공유 설정 (TypeScript, Tailwind 테마)
```

## 시작하기

### 요구사항

- Node.js >= 20.9 (개발은 `.nvmrc`의 24 LTS 기준)
- pnpm 9.x

### 설치

```bash
pnpm install
```

### 환경 변수 설정

각 앱 폴더에 `.env.local` 파일 생성:

```bash
# apps/blog/.env.local & apps/admin/.env.local
NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# apps/blog/.env.local (이메일 알림용)
RESEND_API_KEY=your-resend-api-key
ADMIN_EMAIL=admin@example.com
EMAIL_FROM=noreply@example.com

# apps/admin/.env.local (AI 기능용)
GEMINI_API_KEY=your-gemini-api-key   # slug 생성
GROQ_API_KEY=your-groq-api-key       # 커버 이미지 프롬프트 생성
CLOUDFLARE_ACCOUNT_ID=your-account-id # 커버 이미지 생성 (Workers AI)
CLOUDFLARE_API_TOKEN=your-api-token   # 커버 이미지 생성 (Workers AI)
```

> **서버 전용 변수를 새로 추가할 때는 `turbo.json`의 `tasks.build.env` 배열에도 등록해야 합니다.**
> Turborepo strict 모드에서 선언되지 않은 변수는 빌드에 전달되지 않고 캐시 해시에도 반영되지 않아,
> 값을 바꿔도 예전 빌드 결과가 재사용됩니다. `NEXT_PUBLIC_*`는 자동 포함되므로 예외입니다.
> 누락 시 `pnpm check-env`(빌드 시 자동 실행)가 빌드를 중단시킵니다.

### 개발 서버 실행

```bash
# 모든 앱 실행
pnpm dev

# 개별 실행
pnpm dev:blog    # http://localhost:3000
pnpm dev:admin   # http://localhost:3001
```

### 빌드

```bash
pnpm build
```

## 주요 기능

### 블로그 (blog)
- SEO 친화적 slug URL (`/posts/stock-average-down-calculator`)
- BlogPosting JSON-LD 구조화 데이터
- ISR (Incremental Static Regeneration, 5분 TTL)
- 마크다운 기반 포스트 렌더링 (코드 문법 하이라이팅)
- 카테고리/태그 필터링, 검색
- 댓글 시스템 (대댓글 지원, 관리자 배지)
- 관리자 로그인 (`/login`) — 로그인하면 댓글이 관리자 이름·배지로 작성됨 (`ADMIN_EMAIL` 계정만 인정)
- 조회수 추적 (IP 해시 기반, 봇 필터링)
- RSS 피드, 사이트맵 (이미지 포함)
- SEO 최적화 (메타 태그, OG 이미지, canonical URL)
- 다크/라이트 테마
- API rate limiting

### 관리자 (admin)
- 포스트 작성/편집 (마크다운 에디터, 이미지 드래그 앤 드롭)
- AI 기반 영문 slug 자동 생성 (Gemini 2.5 Flash)
- AI 커버 이미지 자동 생성 (Groq으로 프롬프트 생성 → Cloudflare Workers AI로 이미지 생성)
- 카테고리/태그/댓글/미디어 관리
- 방문자 통계 대시보드 (일별 조회수, 디바이스, 브라우저, 유입경로)
- 블로그 설정 (대문 이미지, 좌우명·한 줄 소개, 추천 글, OG 이미지)
- 세션 기반 인증 + 비활성 타임아웃

## 라이선스

MIT
