-- ────────────────────────────────────────────────────
-- 0068_signup_bonus_expiry.sql
-- 2026-12-16 사용자 지시 — 가입 축하 크레딧(일반 4,000 / BFM회원 10,000)에
-- 가입일로부터 2주(14일) 사용기한을 둔다. 기한 내 다 쓰지 못한 "남은" 가입
-- 크레딧만 회수하고(이미 생성 등으로 소진한 만큼은 건드리지 않음), 이후
-- 구매/지급된 크레딧에는 영향 없다. 실제 회수는 크론 없이, 세션 확인
-- (getUserFromToken, 거의 모든 페이지 로드에서 /api/auth/me를 통해 호출됨)
-- 시점에 지연 처리한다 — src/index.tsx applySignupBonusExpiryIfNeeded 참고.
-- ────────────────────────────────────────────────────

ALTER TABLE users ADD COLUMN signup_bonus_credits INTEGER NOT NULL DEFAULT 0; -- 가입 시 지급된 원래 가입 크레딧 액수
ALTER TABLE users ADD COLUMN signup_bonus_expires_at TEXT;                   -- 가입 크레딧 만료 시각(가입일+14일)
ALTER TABLE users ADD COLUMN signup_bonus_expired INTEGER NOT NULL DEFAULT 0; -- 만료 회수 처리 완료 여부(중복 회수 방지)
