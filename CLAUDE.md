# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 작성 규칙

- **모든 문서와 주석은 한국어로 작성한다**
- 코드 내 주석, README, 커밋 메시지 설명 등 모두 한국어 사용
- 예외: `apps/admin/AGENTS.md`는 `next dev`가 자동으로 만들고 지워도 다시 만드는 영어 파일이다. 손대지 않고 그대로 커밋해 둔다

## 프로젝트 개요

Noopdaa Blog는 Turborepo 모노레포로 구성된 블로그 플랫폼. 공개 블로그(blog)와 관리자 대시보드(admin) 두 개의 Next.js 16 앱과 공유 패키지들로 구성. pnpm 9.x 사용.

## 명령어

```bash
# 개발
pnpm dev              # 모든 앱 실행 (blog:3000, admin:3001)
pnpm dev:blog         # 블로그만 실행
pnpm dev:admin        # 관리자만 실행

# 빌드 & 린트
pnpm build            # 전체 빌드 (Turbo 캐싱 사용)
pnpm lint             # 전체 린트
pnpm check-env        # turbo.json env 선언 누락 검사 (빌드 시 자동 실행)
pnpm clean            # 캐시 및 node_modules 삭제

# 데이터베이스 타입 (packages/database 디렉토리에서 실행)
pnpm generate-types   # Supabase 타입 재생성 → database.types.ts
```

테스트 프레임워크는 설정되어 있지 않음.

## 아키텍처

```
apps/
├── blog/             # 공개 블로그 (포트 3000)
│   └── src/
│       ├── app/      # 포스트, 댓글, RSS, 사이트맵, API 라우트
│       │   └── posts/
│       │       ├── (list)/   # route group: 목록 전용 (loading.tsx 스코프 분리)
│       │       └── [slug]/   # 포스트 상세 (slug 기반 URL)
│       ├── components/  # Header, Footer, PostCard, HeroSection, Comments 등
│       └── lib/      # supabase/, types.ts, database.types.ts, analytics/
└── admin/            # 관리자 대시보드 (포트 3001)
    └── src/
        ├── app/
        │   ├── (auth)/       # /login, /signup (비보호)
        │   └── (dashboard)/  # /dashboard/* (인증 필요)
        ├── components/  # PostEditor, Sidebar, StatsCards 등
        ├── lib/      # supabase/, types.ts, database.types.ts
        └── proxy.ts       # 인증 체크: 미인증 → /login 리다이렉트 (Next.js 16 규약)

packages/
├── ui/               # 공유 컴포넌트 (Button, Input, Card, Spinner) + cn() 유틸
├── database/         # Supabase auto-generated 타입 + 공유 타입 별칭 (`@noopdaa/database/types`로 앱에서 re-export)
└── config/           # 공유 tsconfig & tailwind 설정
```

## 주요 패턴

**Supabase 클라이언트 사용:**
- 브라우저: `createClient()` - `@/lib/supabase/client` (blog에서는 `/login`의 로그인·로그아웃에만 사용)
- 서버(세션 필요): `createServerClient()` - `@/lib/supabase/server`. 쿠키를 읽는다. blog에서는 API 라우트와 `/posts` 목록에서만 쓴다
- 공개 데이터 (blog): `createPublicClient()` - `@/lib/supabase/public`. 쿠키를 읽지 않는다. **ISR로 저장되는 곳(layout, 홈, 글 상세, Footer, sitemap, RSS)은 반드시 이것을 쓴다.** `createServerClient()`를 한 곳이라도 쓰면 `cookies()` 때문에 페이지가 요청마다 렌더링되고 `revalidate` 설정이 조용히 무시된다 (2026-12까지 실제로 그랬다). 바꾼 뒤에는 `pnpm build`의 라우트 표에서 `/`와 `/posts/[slug]`에 Revalidate 값이 보이는지 확인한다
- **blog 댓글**: `Comments.tsx`는 Supabase SDK를 직접 사용하지 않고 서버 API(`/api/auth/check`, `/api/comments`)를 통해 통신. ISR 환경에서 SDK 세션 순환 루프 방지를 위한 설계
- 쿠키 기반 세션 관리, `NEXT_PUBLIC_COOKIE_DOMAIN`으로 서브도메인 간 세션 공유 가능. 값이 접속 중인 호스트와 맞지 않으면 브라우저가 세션 쿠키를 조용히 버리므로, 도메인이 다른 환경에서는 반드시 비워둔다

**관리자 판정 (blog):**
- `isAdminUser()` - `@/lib/auth`. **`ADMIN_EMAIL`과 일치하는 계정만 관리자로 인정한다**
- 세션 존재 여부(`!!user`)로 판정하지 말 것. Supabase anon key는 설계상 공개 값이라, 계정을 만들 수 있는 사람은 누구나 관리자 배지를 달 수 있게 된다
- `ADMIN_EMAIL` 미설정 시 항상 false (fail-closed). 서버 전용 변수라 클라이언트에 노출되지 않는다
- `/api/auth/check`(배지 표시 여부)와 `/api/comments`(INSERT 시 `is_admin`) 양쪽에서 동일하게 사용. 한쪽만 고치면 판정이 어긋난다
- blog `/login`은 로그인 후 `/api/auth/check`로 세션 저장과 관리자 여부를 재확인하고, 실패 시 `signOut()` 후 에러를 표시한다 (쿠키가 저장되지 않았는데 성공한 것처럼 보이는 상황 방지)
- 클라이언트에서 `/api/auth/check`를 호출할 때는 **반드시 `fetchAuthCheck()` - `@/lib/auth-client`를 사용**한다. 해당 엔드포인트에 IP 기준 rate limit(분당 10회)이 걸려 있어, Header와 Comments가 각각 직접 `fetch`하면 방문자가 포스트를 빠르게 넘길 때 429에 걸린다. 모듈 레벨에서 요청을 공유하며, 로그인 직후 재확인은 `fetchAuthCheck(true)`
- 헤더 로그인/로그아웃 버튼은 `?next=<현재 경로>`로 복귀 경로를 넘긴다. `next`는 내부 경로만 허용 (open redirect 방지)

**패키지 간 import:**
- UI: `import { Button, Card, LoadingSpinner } from "@noopdaa/ui"`
- 타입: `import type { Post, Category } from "@/lib/types"` (각 앱에서 `@noopdaa/database/types` re-export)
- 공통 합성 타입: `PostWithCategory`, `SiteSettings`는 `@/lib/types`에 정의 (중복 선언 금지)
- `cn()` 유틸: `import { cn } from "@noopdaa/ui"` (clsx + tailwind-merge)

**admin 공유 유틸 (`@/lib/utils`):**
- `getDateString(offset)` - KST 기준 날짜 문자열 생성 (예: `getDateString(-30)`)
- `formatFileSize(bytes)` - 파일 크기 포맷 (예: `1.5 MB`)
- `generateSlug(name)` - URL slug 생성 (한글 지원)
- `formatDateKR(dateStr)` - 한국어 날짜 포맷

**admin 경로와 revalidatePath:**
- `(dashboard)`는 route group이라 URL에 포함되지 않는다. 미디어 화면은 `/media`이지 `/dashboard/media`가 아니다 (`/dashboard`는 대시보드 홈 하나뿐)
- 서버 액션의 `revalidatePath()`에는 폴더 경로가 아니라 실제 URL을 적는다 (예: `revalidatePath("/media")`)

**admin 목록 화면 (페이지 나누기·일괄 삭제):**
- 포스트·미디어·댓글 목록은 `?page=` 쿼리로 페이지를 나눈다 (미디어 24, 댓글 20). 번호 UI는 `Pagination` - `@/components/Pagination`, 쿼리 값 정리는 같은 파일의 `parsePage()`
- 마지막 페이지의 항목을 모두 지우면 빈 페이지가 남으므로, `page`가 범위를 넘으면 서버 컴포넌트에서 마지막 페이지로 `redirect()`한다
- 미디어·댓글은 체크박스로 여러 개를 골라 지울 수 있다 (`deleteMediaBulk`, `deleteComments`, 한 번에 최대 100개). 선택 상태는 현재 목록에 있는 항목만 유효하게 계산한다
- 글 편집기의 미디어 선택 창(`MediaLibraryModal`)은 전체 목록을 받아 검색하되 30장씩 "더 보기"로 그린다
- 포스트 목록은 보던 위치(페이지·상태 필터)를 편집 화면 링크에 쿼리로 실어 보낸다 (`/posts/{id}/edit?page=2&status=draft`). `buildListQuery()`/`buildListHref()` - `posts/list-href.ts`. 편집 화면은 이 값으로 `PostEditor`의 `listHref`를 만들어 '← 목록' 버튼과 수정 저장 후 이동에 쓴다 (새 글 저장은 첫 페이지로). 목록에 필터를 추가하면 이 함수에도 넣어야 돌아올 때 유지된다
- `PostEditor`는 화면을 열 때의 입력값과 비교해 변경 여부(`isDirty`)를 판단하고, 변경이 있으면 '← 목록'에서 확인 모달을, 새로고침·탭 닫기에서 브라우저 기본 경고를 띄운다. 저장 대상 입력란을 추가하면 `snapshotOf()`에도 넣는다. 브라우저 뒤로 가기와 사이드바 이동은 막지 않는다

**admin 인증 흐름:**
- `proxy.ts`가 모든 요청에서 세션 체크 (Next.js 16에서 middleware → proxy로 명칭 변경)
- 미인증 → `/login` 리다이렉트, 인증 완료 시 `/login` → `/dashboard` 리다이렉트
- 예외: `/api/auto-post*`는 matcher에서 빠져 있고 전용 토큰으로 인증한다 (아래 "자동 포스팅 API" 참고)
- 라우트 그룹: `(auth)` = 공개, `(dashboard)` = 보호

**마크다운:**
- 에디터 (admin): `@uiw/react-md-editor`, 이미지 업로드 시 최대 1920px 축소 + WebP 변환 (아래 "업로드 이미지 변환" 참고)
- 에디터의 이미지 삽입(업로드 버튼·붙여넣기·드래그·미디어 라이브러리)은 본문 끝이 아니라 **커서 위치**에 넣는다. `MarkdownEditor`의 `insertAt()`을 쓰고, 본문 끝에 덧붙이는 코드를 새로 만들지 않는다. 툴바 커맨드에서는 `execute(state, api)`의 `state.selection.start`와 `api.textArea`로 위치를 잡는다
- 렌더링 (blog): `react-markdown` + `remark-gfm` + `rehype-highlight`

**Toast 알림:**
- `sonner` 라이브러리 사용 (blog, admin 양쪽 설치됨)
- `<Toaster>` 컴포넌트는 각 앱 `layout.tsx`에 포함
- 사용법: `import { toast } from "sonner"` → `toast.success()`, `toast.error()`
- `alert()` 사용 금지, 반드시 `toast`로 대체
- `confirm()` 사용 금지, 커스텀 확인 모달로 대체

**에러 처리 패턴:**
- Supabase 쿼리 후 반드시 `{ data, error }` 구조분해하여 `error` 확인
- 에러 시 `toast.error("메시지")` 호출
- 성공 시 `toast.success("메시지")` 호출 (CUD 작업)

**로딩 상태 처리:**
- 페이지 이동: Next.js `loading.tsx` 파일 사용 (각 라우트별 스켈레톤 UI)
- `loading.tsx`는 같은 레벨의 page + 하위 children까지 Suspense로 감싸므로, 형제 라우트와 스켈레톤이 겹칠 경우 route group `()`으로 스코프 분리 필요
- 필터/검색 등 같은 라우트 내 네비게이션: `useTransition` + `isPending`으로 로딩 표시
- 컴포넌트 로딩: `LoadingSpinner`, `PageLoadingSpinner` 컴포넌트 (`@noopdaa/ui`)
- 버튼 로딩: `Button`의 `isLoading` prop 사용
- 삭제/수정 작업: 개별 항목 ID로 로딩 상태 추적 (`deletingId`, `actionLoading`)

**폼 컴포넌트 주의사항:**
- 폼 컴포넌트는 부모 컴포넌트 외부에 정의 (내부 정의 시 상태 변경마다 remount되어 입력 포커스 유실)
- 비동기 작업 시 중복 클릭 방지: `if (isSubmitting) return;` + `try-finally`로 상태 관리
- admin 폼 관리: `useState` + 직접 `handleSubmit` 패턴 사용 (`react-hook-form` 미사용)

**이미지 최적화:**
- 배경 이미지는 CSS `background-image` 대신 Next.js `Image` 컴포넌트 + `fill` + `object-cover` 사용
- 마크다운 본문 이미지: `PostContent`의 react-markdown `img` 컴포넌트 (외부 URL 대응)
- HeroSection, 포스트 상세 커버 이미지에 `priority` 속성 적용

**업로드 이미지 변환 (admin):**
- `optimizeImage(file, options)` - `@/lib/image`. 브라우저 canvas로 1920px 초과분을 줄이고 더 작은 포맷으로 바꾼다 (Supabase 무료 플랜 스토리지 1GB 절약용). 브라우저 전용이라 서버 액션에서는 호출할 수 없고, 폼 제출 전 클라이언트에서 변환해 넘긴다
- 본문 이미지(`useImageUpload`)와 미디어 관리는 **WebP**, 포스트 썸네일은 **JPEG**. 썸네일은 `thumbnail_url`이 og:image로 그대로 나가서 크롤러 호환성이 확실한 포맷을 쓴다
- GIF(애니메이션 유실)·SVG는 변환하지 않는다. WebP는 변환 결과가 더 크면 원본을 올리지만, JPEG(썸네일)는 호환성이 목적이라 용량이 늘어도 항상 변환한다. 브라우저가 해당 포맷을 인코딩하지 못하면 원본을 올린다
- 저장 확장자는 `getImageExtension(file)` - `@/lib/image`로 **변환된 파일의 타입**에서 정한다. 원본 이름에서 따면 내용과 어긋나고, 확장자 없는 이름에서는 이름 전체가 확장자가 된다
- 미디어 삭제(`media/actions.ts`)는 스토리지 `remove()` 결과를 확인한다. 권한이 없어도 에러 없이 빈 배열이 오므로, 빈 배열이면 공개 URL에 HEAD 요청을 보내 파일이 남아 있는지로 "삭제 실패"와 "이미 없음"을 구분한다. `storage.objects`에 SELECT 정책이 없으면 `remove()`가 조용히 아무것도 지우지 않는다
- AI 생성 썸네일(`api/generate-thumbnail`)은 Groq로 프롬프트를 만들고 Cloudflare Workers AI(`flux-2-klein-4b`, 1344x768)로 그린다. 무료 플랜 한도는 계정 전체 하루 10,000 Neurons(장당 약 100)이고 넘으면 과금 없이 실패한다. 결과가 거의 무압축 JPEG(약 700KB)라 업로드 전에 `optimizeImage(..., { reencode: true })`로 다시 압축한다. 외부 모델은 예고 후 종료되므로(2026-08 Groq Llama 3.1 종료로 기능이 멈춘 적 있음) 실패 시 서버 로그의 API 응답부터 확인한다
- 아바타·사이트 이미지(대문·OG)는 교체 시 기존 파일을 지워 용량이 쌓이지 않으므로 변환하지 않는다
- 브라우저를 거치지 않는 경로(자동 포스팅)는 canvas가 없어 `compressImage(buffer, format)` - `@/lib/server-image`(sharp)를 쓴다. 규칙은 같다 (썸네일 JPEG, 본문 WebP). Cloudflare 호출은 `generateImage(prompt, kind)` - `@/lib/ai-image`로 admin 버튼과 자동 포스팅이 함께 쓴다

**자동 포스팅 API (admin):**
- 주간 클라우드 예약 작업(Claude Code routine)이 그 주의 이슈를 조사해 글을 쓰고 이 API로 **초안**을 등록한다. 발행은 사람이 admin에서 검토한 뒤 한다
- `GET /api/auto-post` (카테고리·최근 글 제목), `POST /api/auto-post` (초안 등록), `POST /api/auto-post/images` (AI 이미지 생성 → 압축 → 업로드 → URL)
- 쿠키 세션이 아니라 `AUTO_POST_SECRET` 토큰(`Authorization: Bearer`)으로 인증한다. `verifyAutoPostRequest()` - `@/lib/auto-post-auth`. 미설정 시 항상 거부 (fail-closed)
- `proxy.ts`의 matcher가 `api/auto-post`만 세션 검사에서 뺀다. 이 경로 아래에 라우트를 추가하면 **토큰 검증을 직접 넣지 않는 한 누구나 호출할 수 있다**
- 쓰기는 `createServiceClient()` - `@/lib/supabase/service`(service role 키, RLS 우회)로 한다. 이 클라이언트는 `api/auto-post` 밖에서 쓰지 않는다
- `status`는 서버가 항상 `draft`로 넣는다. 요청 값으로 발행할 수 있게 바꾸지 말 것 (토큰이 새도 공개 글이 생기지 않게 하는 장치)
- 썸네일·본문 이미지는 자체 `media` 버킷 URL만 받는다 (외부 이미지는 400). 저작권·링크 깨짐 방지
- 글쓴이는 `AUTO_POST_AUTHOR_ID`. PostEditor가 본인 글만 수정하게 막고 있어서, 관리자 본인의 `auth.users.id`여야 admin에서 편집할 수 있다
- 토큰을 바꿀 때는 Vercel(admin)과 예약 작업 클라우드 환경의 Network secret 두 곳을 함께 바꾼다
- 예약 작업이 따르는 절차와 글쓰기 규칙(주제 선정, 사실 확인, 기계가 쓴 티를 줄이는 문체 규칙, 이미지 프롬프트)은 `docs/auto-post/weekly-post.md`에 있다. 글의 품질을 고치려면 이 문서를 고치고 main에 push한다

**React Compiler:**
- `reactCompiler: true` 활성화됨 (blog, admin 양쪽 `next.config.ts`)
- 자동 메모이제이션이 적용되므로 `useMemo`/`useCallback`이 대부분 불필요
- 수동 `useMemo`/`useCallback`이 남아있어도 해가 되지 않음 (컴파일러가 무시)

**Dynamic Import:**
- 큰 클라이언트 라이브러리(react-markdown, recharts 등)는 `next/dynamic`으로 동적 로드
- 서버 컴포넌트에서 `ssr: false`를 사용할 경우 별도 클라이언트 래퍼 파일 필요 (예: `ChartLoaders.tsx`)
- `export const dynamic = "force-dynamic"`와 이름 충돌 시 `import nextDynamic from "next/dynamic"` 사용

**캐싱 전략:**
- 블로그 홈: `revalidate = 3600` (1시간)
- 포스트 목록: `force-dynamic` (검색/필터 지원)
- 포스트 상세: `revalidate = 300` (5분 ISR)
- sitemap·RSS: `revalidate = 3600`. sitemap은 주기를 명시하지 않으면 빌드 시점에 굳는다. RSS에는 `Cache-Control`을 직접 달지 않는다 (CDN이 따로 붙들어 즉시 갱신이 먹지 않는다)
- admin 통계: `revalidate = 60` (1분)
- 위 주기는 안전장치이고, 실제 반영은 **즉시 갱신**이 맡는다 (아래)

**blog 즉시 갱신 (admin → blog):**
- admin에서 blog에 보이는 데이터를 저장하면 `revalidateBlog()` - `@/lib/blog-revalidate`가 blog의 `POST /api/revalidate`를 호출해 저장본 전체(모든 페이지 + sitemap + RSS)를 비운다. 다음 요청에서 새로 만들어진다
- 연결된 곳: 글 저장·삭제(`PostEditor`, `PostsTable`), 블로그 설정, 카테고리, 태그 수정·삭제. **blog에 보이는 데이터를 쓰는 경로를 admin에 새로 만들면 이 호출을 넣어야 한다.** 빠뜨리면 글 상세 최대 5분, 홈 최대 1시간 늦게 반영된다
- 글 편집기처럼 브라우저에서 Supabase로 직접 쓰는 곳은 `revalidateBlogAction()` - `posts/actions.ts`(서버 액션)를 거친다. 토큰을 브라우저에 내보내지 않기 위해서다
- `REVALIDATE_SECRET` 토큰(`Authorization: Bearer`)으로 인증하고, 미설정 시 거부한다 (fail-closed). blog와 admin에 같은 값을 넣는다
- 갱신 실패는 저장을 실패시키지 않는다. 경고 토스트만 띄우고 시간 주기에 맡긴다
- 한 글의 변경이 홈 목록·이웃 글의 이전/다음 링크·sitemap·RSS에 걸쳐 있어 경우를 나누지 않고 전체를 비운다. 글이 수백 개로 늘면 태그 단위로 바꾼다
- 자동 포스팅 API는 초안만 만들므로 호출하지 않는다

**조회수 표시 (blog):**
- 홈과 글 상세는 저장본이라 본문에 박힌 조회수는 저장 시점 값에 멈춘다. `ViewCount` - `@/components/ViewCount`가 서버 값을 먼저 그리고 `/api/posts/views`에서 최신 값을 받아 바꿔 그린다
- 클라이언트에서는 `fetchViewCount()` - `@/lib/views-client`를 쓴다. 같은 화면의 요청을 한 번으로 묶는다 (홈은 글 6개에 요청 1번)
- `PostRow`는 `liveViews` prop을 준 곳(홈)에서만 실시간 값을 쓴다. `/posts` 목록은 요청마다 렌더링돼 서버 값이 이미 최신이다
- 조회수처럼 계속 바뀌는 값을 ISR 페이지에 새로 넣을 때는 같은 방식으로 분리한다

**Supabase keep-alive (blog):**
- Supabase 무료 플랜은 7일간 활동이 없으면 프로젝트를 자동 일시정지한다. 정지되면 DB/Auth/Storage가 모두 멈춘다
- `apps/blog/vercel.json`의 cron이 매일 1회 `/api/cron/keep-alive`를 호출해 가벼운 count 쿼리로 활동 기록을 남긴다
- Vercel Hobby 플랜은 cron이 하루 1회로 제한되지만, 임계값이 7일이라 충분하다
- 라우트는 `CRON_SECRET` 미설정 시 요청을 거부한다 (fail-closed). Vercel에 값을 등록해야 Cron이 `Authorization: Bearer` 헤더를 붙인다

**프로덕션 도메인 구성:**
- blog → `noopdaa.com` (apex가 정식 주소, `www`는 308 리다이렉트)
- admin → `admin.noopdaa.com`
- 양쪽 프로덕션에 `NEXT_PUBLIC_COOKIE_DOMAIN=.noopdaa.com` 설정 → 한 브라우저 안에서 blog↔admin 세션 공유 (댓글 관리자 배지)
- **로컬은 이 값을 반드시 비워둔다.** `localhost`는 `.noopdaa.com` 쿠키를 받지 못해 로그인이 조용히 깨진다
- 메일 발신은 `noreply@noopdaa.com` (Resend에 DKIM/SPF/DMARC 등록됨). 도메인을 바꾸면 Resend 재인증이 필요하다
- SEO 출력(canonical·sitemap·RSS·robots·JSON-LD)은 전부 `NEXT_PUBLIC_SITE_URL` 하나에서 파생된다. 도메인 변경 시 이 변수만 바꾸고 재배포하면 된다

**디자인 시스템 (blog, "잉크와 여백"):**
- 색은 `globals.css`의 CSS 변수(`--paper`, `--ink`, `--line`, `--accent` 등)로 정의하고 `.dark`에서 값만 바꾼다. Tailwind에서는 `bg-paper` `bg-paper-2` `bg-paper-3` `text-ink` `text-ink-2` `text-ink-3` `border-line` `text-accent` `bg-accent-soft`로 쓴다. 색마다 `dark:` 변형을 붙이지 않는다
- **Tailwind v4 (CSS-first)**: JS config 없음. 공유 테마는 `packages/config/tailwind.css`(`@theme inline` 토큰, `dark` 커스텀 변형, v3 Preflight 호환 레이어)이고 각 앱 `globals.css`가 `@import "tailwindcss"` 뒤에 가져온다. `packages/ui`의 클래스는 `@source`로 스캔 경로에 포함돼 있다
- v4에서는 **레이어 밖 일반 규칙이 유틸리티보다 항상 우선**한다. `body`·`:root` 같은 기본 스타일은 반드시 `@layer base` 안에 두고, 유틸리티를 의도적으로 덮어쓰는 규칙(`.prose` 오버라이드 등)만 레이어 밖에 둔다. `space-y-*`는 `:where()`로 감싸져 특이도가 낮으므로, 자식에 margin 규칙이 있는 곳(prose 목록)에서는 `li + li` 같은 명시적 선택자를 쓴다
- 토큰이 `@theme inline`이라 `bg-ink/60` 같은 투명도 수식어도 `color-mix()`로 동작한다. v3→v4 리네임(`shadow-sm→shadow-xs`, `rounded-sm→rounded-xs`, `outline-none→outline-hidden`, `bg-gradient-to-*→bg-linear-to-*`)이 적용돼 있으니 새 코드도 v4 이름을 쓴다
- 폰트는 `apps/blog/src/app/fonts.ts`에서 next/font로 로드한다: 본문 Pretendard(`font-sans`, npm `pretendard` 패키지의 woff2를 `next/font/local`로 셀프 호스팅), 제목 Hahmlet(`font-serif`), 날짜·메타 Fira Code(`font-mono`)
- 카드·그림자·블러·그라데이션 대신 1px 선(`border-line`)과 여백으로 구획한다. 인디고(`accent`)는 카테고리 라벨·링크 hover·활성 상태·관리자 배지에만 쓴다. 기본 버튼은 먹색(`bg-ink text-paper`)
- 날짜 표시는 `formatDateDot()` - `@/lib/format` ("2026.04.04", KST). 발췌·메타 설명·RSS는 `stripMarkdown()`/`makeExcerpt()` - `@noopdaa/ui`로 마크다운 기호를 걷어낸 뒤 쓴다 (admin 자동 발췌도 동일)
- 홈 구성: 대문 이미지(`hero_image_url`, 오버레이 없이 그대로) → 좌우명(`site_description`) + 한 줄 소개(`site_intro`, 비우면 숨김) → 카테고리 줄 → 추천 글(`hero_post_ids`, 첫 글 크게) → 최근 포스트 목록(`PostRow`)
- 디자인 시안(캔버스)과 코드가 어긋나면 코드가 아니라 시안을 먼저 의심한다. 시안은 썸네일을 자리표시자로 그렸다

**다크모드:**
- `next-themes` 사용, class 기반. v4에서는 `packages/config/tailwind.css`의 `@custom-variant dark (&:where(.dark, .dark *))`가 `dark:` 변형을 정의한다
- 커스텀 primary 컬러 팔레트 (indigo 계열)

## 데이터베이스 스키마

테이블: `posts`, `categories`, `tags`, `post_tags`, `comments`, `media`, `profiles`, `page_views`, `site_settings`

- `posts`: status ENUM (`draft`/`published`), `slug` UNIQUE, `updated_at` DB 트리거로 자동 갱신 (클라이언트에서 수동 설정 불필요). 단, 조회수만 바뀐 UPDATE에서는 갱신하지 않는다. `updated_at`이 sitemap `lastmod`와 JSON-LD `dateModified`로 나가기 때문이다
- `posts.view_count`: `page_views` INSERT 시 DB 트리거(`sync_post_view_count`)로 자동 +1 (RPC 직접 호출 금지)
- `comments`: `is_approved` DB 기본값 false이나, blog에서 댓글 작성 시 `is_approved: true`로 삽입 (즉시 노출). `parent_id`로 대댓글 지원
- `post_tags`: 다대다 관계 조인 테이블
- `site_settings`: `site_intro`는 홈 한 줄 소개(nullable, admin 블로그 설정 > 기본 정보). `hero_post_ids`는 admin에서 '추천 글'로 부른다 (최대 3개, 순서 유지)
- RLS 정책: 공개 데이터 SELECT 허용, CUD는 인증 필요

스토리지: `media` 버킷 (경로: `uploads/{timestamp}-{random}.{ext}`)

**날짜/시간 기준:**
- 통계, 방문자 집계, 날짜 표시 등 **날짜 기반 필터/그룹/표시**는 한국 시간(KST, UTC+9) 기준
- 날짜 문자열 생성: `toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" })` 사용 (`toISOString()` 사용 금지)
- DB 타임스탬프 필드(`published_at` 등)는 ISO 형식 허용 (서버에서 UTC 저장)

스키마 파일: `supabase/schema.sql`, 마이그레이션: `supabase/migrations/`

## 환경 변수

`.env.local`에 필요한 변수 (각 앱 디렉토리에 별도 생성):

**공통 (blog & admin):**
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_COOKIE_DOMAIN` (선택, 서브도메인 세션 공유용)

**admin 전용:**
- `GEMINI_API_KEY` (AI slug 생성, 서버 전용)
- `GROQ_API_KEY` (커버 이미지 프롬프트 생성, 요약·메타 설명 AI 생성, 서버 전용)
- `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (커버 이미지 생성 - Workers AI, 서버 전용)
- `AUTO_POST_SECRET` (자동 포스팅 API 토큰, 서버 전용)
- `AUTO_POST_AUTHOR_ID` (자동 포스팅 초안의 글쓴이 `auth.users.id`, 서버 전용)
- `SUPABASE_SERVICE_ROLE_KEY` (자동 포스팅 API의 DB·스토리지 쓰기, 서버 전용. RLS를 우회하므로 다른 용도로 쓰지 않는다)
- `BLOG_URL` (blog 주소, 즉시 갱신 호출 대상. 로컬 `http://localhost:3000`, 운영 `https://noopdaa.com`, 서버 전용)
- `REVALIDATE_SECRET` (blog 즉시 갱신 토큰, blog와 같은 값, 서버 전용)

**blog 전용:**
- `RESEND_API_KEY` (이메일 알림)
- `ADMIN_EMAIL`
- `EMAIL_FROM`
- `NEXT_PUBLIC_NAVER_SITE_VERIFICATION` (선택)
- `CRON_SECRET` (Vercel Cron 인증, 서버 전용)
- `REVALIDATE_SECRET` (즉시 갱신 API 토큰, admin과 같은 값, 서버 전용)

### 환경 변수 추가 시 필수 절차

서버 전용 변수(`NEXT_PUBLIC_` 접두사가 **없는** 변수)를 새로 추가할 때는 `turbo.json`의 `tasks.build.env` 배열에도 **반드시 등록**한다.

Turborepo는 2.0부터 strict 모드가 기본이라, 선언되지 않은 변수는 빌드 태스크에 전달되지 않고 캐시 해시에도 반영되지 않는다. 값을 바꿔도 해시가 그대로여서 예전 빌드 결과가 재사용되므로, preview 설정이 production에 그대로 배포되는 사고로 이어질 수 있다.

`NEXT_PUBLIC_*`는 Turborepo 프레임워크 추론이 자동 포함하므로 별도 선언이 필요 없다.

등록해야 할 곳:

| 위치 | 목적 |
|---|---|
| `apps/*/.env.local` | 로컬 개발 |
| `apps/*/.env.example` | 문서화 |
| `turbo.json`의 `tasks.build.env` | strict 모드 전달 + 캐시 해시 |
| Vercel 프로젝트 Environment Variables | 배포 런타임 |

Vercel 등록 시 API 키는 **Secret** 유형(값 재확인 불가, 빌드 로그 자동 마스킹)으로 하고 **Production 환경을 반드시 체크**한다. Secret은 Development 환경을 지원하지 않으므로 로컬은 `.env.local`을 사용한다. 등록 후 재배포해야 반영된다.

`turbo.json` 등록 누락은 `scripts/check-env.mjs`가 자동으로 잡는다. 소스의 `process.env` 참조와 `.env.example` 키를 `turbo.json` 선언과 대조하며, 각 앱의 `build` 스크립트 앞단에서 실행되므로 **누락 시 Vercel 배포가 실패**한다. 로컬에서는 `pnpm check-env`로 단독 실행할 수 있다.
