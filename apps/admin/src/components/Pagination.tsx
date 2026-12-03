import Link from "next/link";
import { Button } from "@noopdaa/ui";

interface PaginationProps {
  page: number;
  totalPages: number;
  /** 페이지 번호를 받아 이동할 주소를 돌려준다 */
  hrefFor: (page: number) => string;
}

/** 현재 페이지 앞뒤 2개와 처음·끝만 남기고 나머지는 말줄임으로 접는다 */
function getPageItems(page: number, totalPages: number): (number | "gap")[] {
  const items: (number | "gap")[] = [];
  let previous = 0;
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) {
      if (p - previous > 1) items.push("gap");
      items.push(p);
      previous = p;
    }
  }
  return items;
}

export function Pagination({ page, totalPages, hrefFor }: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <nav className="flex flex-wrap items-center justify-center gap-2" aria-label="페이지">
      {page > 1 && (
        <Link href={hrefFor(page - 1)}>
          <Button variant="outline" size="sm">
            이전
          </Button>
        </Link>
      )}
      {getPageItems(page, totalPages).map((item, index) =>
        item === "gap" ? (
          <span key={`gap-${index}`} className="px-1 text-gray-400">
            …
          </span>
        ) : (
          <Link key={item} href={hrefFor(item)} aria-current={item === page ? "page" : undefined}>
            <Button variant={item === page ? "primary" : "outline"} size="sm">
              {item}
            </Button>
          </Link>
        )
      )}
      {page < totalPages && (
        <Link href={hrefFor(page + 1)}>
          <Button variant="outline" size="sm">
            다음
          </Button>
        </Link>
      )}
    </nav>
  );
}

/** searchParams의 page 값을 1 이상의 정수로 정리한다 */
export function parsePage(value: string | undefined): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(page) && page >= 1 ? page : 1;
}
