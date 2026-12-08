"use client";

import { useEffect, useState } from "react";
import { formatViews } from "@/lib/format";
import { fetchViewCount } from "@/lib/views-client";

interface ViewCountProps {
  postId: string;
  /** 서버가 렌더링할 때의 값. ISR 저장본에서는 저장 시점 값이다 */
  initial: number | null | undefined;
}

/**
 * 조회수 표시. 서버 값을 먼저 그리고, 최신 값을 받아 오면 바꿔 그린다.
 * ISR로 저장되는 페이지(홈·글 상세)에서 조회수만 실시간으로 보이게 하려고 쓴다.
 */
export function ViewCount({ postId, initial }: ViewCountProps) {
  const [count, setCount] = useState(initial);

  useEffect(() => {
    let cancelled = false;
    fetchViewCount(postId).then((latest) => {
      if (!cancelled && latest !== null) setCount(latest);
    });
    return () => {
      cancelled = true;
    };
  }, [postId]);

  return <>{formatViews(count)}</>;
}
