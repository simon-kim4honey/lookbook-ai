-- ────────────────────────────────────────────────────
-- 0064_video_course_progress.sql
-- 2026-12-03 사용자 지시 — 영상 시청 중 끊겼을 때 다음 접속(다른 기기 포함)에서 이어보기가
-- 가능하도록 서버(D1)에 재생 위치를 저장한다. 사용자×파일 조합당 마지막 위치 하나만
-- 유지하면 되므로 복합 기본키로 둔다.
-- ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS video_course_progress (
  user_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  position_seconds REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, file_id)
);
