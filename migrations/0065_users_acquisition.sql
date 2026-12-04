-- ────────────────────────────────────────────────────
-- 0065_users_acquisition.sql
-- 2026-12-04 사용자 지시 — 모든 유저의 유입경로(마케팅 채널)/유입횟수 확인 기능.
-- 가입 시점(최초 방문, first-touch)의 UTM 파라미터 + 리퍼러 도메인 + 최초 방문
-- 경로를 저장하고, 로그인된 세션의 방문(/api/visit/ping)마다 visit_count를 늘린다.
-- 기존 referrer 컬럼(BFM회원/코오롱 FnC/한섬 — 제휴사 구분)과는 별개 개념이다.
-- ────────────────────────────────────────────────────

ALTER TABLE users ADD COLUMN utm_source TEXT;
ALTER TABLE users ADD COLUMN utm_medium TEXT;
ALTER TABLE users ADD COLUMN utm_campaign TEXT;
ALTER TABLE users ADD COLUMN referrer_domain TEXT; -- 가입 시점 document.referrer 호스트명 (없으면 'direct')
ALTER TABLE users ADD COLUMN landing_path TEXT;    -- 최초 방문 경로 (예: '/', '/model', '/gov-support')
ALTER TABLE users ADD COLUMN visit_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN last_visit_at TEXT;

CREATE INDEX IF NOT EXISTS idx_users_utm_source ON users(utm_source);
