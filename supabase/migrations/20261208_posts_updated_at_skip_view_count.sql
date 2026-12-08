-- ============================================
-- posts.updated_at: 조회수만 바뀐 UPDATE에서는 갱신하지 않는다
-- ============================================
-- 문제: page_views INSERT → sync_post_view_count()가 posts.view_count를 +1 하는데,
-- 이 UPDATE에도 update_posts_updated_at 트리거가 돌아 updated_at이 조회될 때마다 바뀌었다.
-- updated_at은 sitemap의 lastmod와 JSON-LD의 dateModified로 나가므로,
-- 검색엔진에 "방금 수정된 글"이라는 잘못된 신호를 계속 보내게 된다.
--
-- 해결: view_count를 뺀 나머지 컬럼이 실제로 달라졌을 때만 트리거를 실행한다.
-- 컬럼 목록을 나열하지 않고 행 전체를 비교하므로, 컬럼이 추가돼도 고칠 필요가 없다.

CREATE OR REPLACE TRIGGER update_posts_updated_at
  BEFORE UPDATE ON public.posts
  FOR EACH ROW
  WHEN ((to_jsonb(OLD) - 'view_count') IS DISTINCT FROM (to_jsonb(NEW) - 'view_count'))
  EXECUTE FUNCTION public.update_updated_at_column();
