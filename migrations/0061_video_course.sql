-- ────────────────────────────────────────────────────
-- 0061_video_course.sql
-- 2026-12-01 사용자 지시 — "작성팁 동영상강의" 판매 기능. 지금은 강의가 1개뿐이라
-- 싱글턴 행(id='main')으로 관리한다(gov_support_config와 같은 패턴). 실제 영상
-- 파일(최대 수백 MB~수 GB)은 D1/KV가 아니라 별도 R2 버킷(ezlook-video-courses,
-- 바인딩 VIDEO_COURSES_R2)에 저장하고, 이 테이블에는 r2_key(오브젝트 키)와
-- file_size_bytes만 보관한다 — 결제 여부는 payment_logs(product='video_course_unlock')
-- 존재만으로 판단하므로 별도 "구매자" 테이블은 두지 않는다.
-- ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS video_course (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '사업계획서 작성팁 동영상 강의',
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  thumbnail_b64 TEXT,
  price_regular INTEGER NOT NULL DEFAULT 0,
  price_bfm INTEGER NOT NULL DEFAULT 0,
  r2_key TEXT,
  file_size_bytes INTEGER,
  duration_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft', -- 'draft' | 'published'
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO video_course (id) VALUES ('main');
