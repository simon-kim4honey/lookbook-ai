-- ────────────────────────────────────────────────────
-- 0063_video_course_files.sql
-- 2026-12-03 사용자 지시 — 강의 동영상이 단일 파일이 아니라 "1교시 11개 파일, 2교시
-- 7개 파일, 총 7GB"짜리 다중 파일 구성임이 확인됐다. video_course 싱글턴 행의
-- r2_key/file_size_bytes 단일 컬럼으로는 표현할 수 없어, 교시(session_no)·순서
-- (sort_order)별로 여러 영상 파일을 담는 전용 테이블을 추가한다. video_course의
-- 기존 r2_key/file_size_bytes 컬럼은 더 이상 쓰지 않지만(이 테이블로 대체), 과거
-- 테스트 업로드가 남아있어도 해롭지 않으므로 그대로 둔다(삭제하지 않음).
-- ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS video_course_files (
  id TEXT PRIMARY KEY,
  session_no INTEGER NOT NULL,       -- 1 = 1교시, 2 = 2교시
  sort_order INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  r2_key TEXT,
  file_size_bytes INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_video_course_files_session ON video_course_files(session_no, sort_order);
