-- ────────────────────────────────────────────────────
-- 0062_video_course_detail_images.sql
-- 2026-12-03 사용자 지시 — "작성팁 동영상강의" 소개 페이지의 실제 상세내용은 글이 아니라
-- 가로폭 860px짜리 GIF 이미지 13~15장을 세로로 이어붙인 "상세페이지" 형태다(기존
-- description 텍스트 필드만으로는 표현이 안 됨). 이미지들은 1건당 수백 KB~수 MB로
-- D1 TEXT에 base64로 15장씩 욱여넣기엔 부담스러워, 영상 파일과 같은 이유로 R2
-- (ezlook-video-courses)에 저장하고 이 테이블엔 R2 키의 순서 배열(JSON)만 둔다.
-- ────────────────────────────────────────────────────

ALTER TABLE video_course ADD COLUMN detail_images TEXT NOT NULL DEFAULT '[]';
