-- media 버킷 SELECT 정책 추가
-- Storage API의 remove()는 DELETE 정책뿐 아니라 SELECT 정책도 요구한다.
-- SELECT 정책이 없으면 에러 없이 아무 파일도 지우지 않아서, admin에서 미디어를
-- 삭제해도 DB 레코드만 사라지고 스토리지 파일은 남아 용량을 차지했다.
-- 버킷이 public이라 파일 URL 접근에는 이 정책이 필요 없고, 노출 범위도 달라지지 않는다.
DROP POLICY IF EXISTS "Allow authenticated selects" ON storage.objects;

CREATE POLICY "Allow authenticated selects"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'media');
