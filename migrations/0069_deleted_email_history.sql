-- ────────────────────────────────────────────────────
-- 0069_deleted_email_history.sql
-- 2026-12-16 사용자 지시 — 어드민 삭제 후 같은 이메일로 재가입할 수 있게 되면서
-- (migrations 0068 이후 users.email을 변형해 UNIQUE 해제), 가입 축하 크레딧을
-- 반복 수령하는 악용을 막기 위해 "이 이메일이 삭제된 적 있는지"를 별도로
-- 기록해둔다. 어드민 삭제 시(email 변형 직전) 원본 이메일을 여기 남기고,
-- 가입 시점에 이 테이블에 있으면(테스트 계정 화이트리스트 제외) 가입 축하
-- 크레딧을 지급하지 않는다 — src/index.tsx wasEmailPreviouslyDeleted() 참고.
-- ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS deleted_email_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT NOT NULL,   -- 변형(mangle) 전 원본 이메일
  user_id     TEXT NOT NULL,   -- 삭제됐던 회원의 id(현재는 email이 변형된 상태로 남아있음)
  deleted_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_deleted_email_history_email ON deleted_email_history(email);
