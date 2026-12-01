-- ────────────────────────────────────────────────────
-- 0057_gov_support_unlock_credits.sql
-- 사업계획서 잠금해제 결제에 "보유 크레딧 사용 + 나머지 카드 결제" 조합 지원.
-- credits_applied: 이 결제에서 크레딧으로 충당한 금액(원, 1크레딧=1원 기준).
-- product='gov_support_unlock'에서만 쓰이고, 기존 크레딧 충전 결제는 항상 0.
-- ────────────────────────────────────────────────────

ALTER TABLE payment_logs ADD COLUMN credits_applied INTEGER NOT NULL DEFAULT 0;
