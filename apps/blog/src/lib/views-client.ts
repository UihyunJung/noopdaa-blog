"use client";

type Resolver = (count: number | null) => void;

// 같은 화면의 ViewCount들이 각자 요청하지 않도록, 같은 틱에 들어온 ID를 모아 한 번에 보낸다.
// 홈은 글 6개가 한꺼번에 마운트되므로 요청이 6번이 아니라 1번 나간다
let queue = new Map<string, Resolver[]>();
let scheduled = false;

async function flush() {
  const batch = queue;
  queue = new Map();
  scheduled = false;

  let views: Record<string, number> = {};
  try {
    const res = await fetch(`/api/posts/views?ids=${[...batch.keys()].join(",")}`, {
      cache: "no-store",
    });
    if (res.ok) {
      views = (await res.json())?.views ?? {};
    }
  } catch {
    // 실패하면 전부 null — 호출부는 서버가 그린 값을 그대로 둔다
  }

  for (const [id, resolvers] of batch) {
    const count = typeof views[id] === "number" ? views[id] : null;
    resolvers.forEach((resolve) => resolve(count));
  }
}

/**
 * 글 하나의 최신 조회수. 실패하거나 값이 없으면 null.
 * 직접 `fetch("/api/posts/views")`하지 말고 이 함수를 쓴다 (요청 묶기 + rate limit 보호).
 */
export function fetchViewCount(postId: string): Promise<number | null> {
  return new Promise((resolve) => {
    const resolvers = queue.get(postId);
    if (resolvers) {
      resolvers.push(resolve);
    } else {
      queue.set(postId, [resolve]);
    }

    if (!scheduled) {
      scheduled = true;
      // 같은 렌더에서 마운트된 컴포넌트들의 effect가 모두 돈 뒤에 보낸다
      setTimeout(flush, 0);
    }
  });
}
