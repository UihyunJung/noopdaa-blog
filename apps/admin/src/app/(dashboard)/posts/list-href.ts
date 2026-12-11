import { parsePage } from "@/components/Pagination";

interface ListParams {
  page?: string;
  status?: string;
}

/**
 * 목록의 현재 위치(페이지·상태 필터)를 쿼리 문자열로 만든다.
 * 편집 화면 링크에 붙여 넘기고, 편집 화면은 이 값으로 돌아갈 목록 주소를 만든다.
 * 기본값(1페이지·전체)은 생략하므로 빈 문자열이 나올 수 있다.
 */
export function buildListQuery({ page, status }: ListParams): string {
  const query = new URLSearchParams();
  const pageNumber = parsePage(page);
  if (pageNumber > 1) query.set("page", String(pageNumber));
  // 허용된 값만 통과시킨다 (주소에 임의 값이 실려 다니지 않게)
  if (status === "draft" || status === "published") query.set("status", status);
  const text = query.toString();
  return text ? `?${text}` : "";
}

/** 돌아갈 목록 주소. 항상 `/posts`로 시작하는 내부 경로다 */
export function buildListHref(params: ListParams): string {
  return `/posts${buildListQuery(params)}`;
}
