-- ────────────────────────────────────────────────────
-- 0056_gov_support_unlock.sql
-- 사업계획서 초안 "A4 1페이지 미리보기 + 결제 잠금" 기능.
-- gov_support_projects.unlocked_at: 결제 완료 시 설정(해당 프로젝트 단위로 전체보기/
-- 다운로드 잠금 해제). payment_logs.product/ref_id: 기존 "크레딧 충전" 결제와
-- 구분하기 위한 범용 상품 구분 컬럼 — 기존 행은 전부 product='credits'로 채운다.
-- ────────────────────────────────────────────────────

ALTER TABLE gov_support_projects ADD COLUMN unlocked_at DATETIME;

ALTER TABLE payment_logs ADD COLUMN product TEXT NOT NULL DEFAULT 'credits'; -- 'credits' | 'gov_support_unlock'
ALTER TABLE payment_logs ADD COLUMN ref_id TEXT; -- product='gov_support_unlock'일 때 gov_support_projects.id

CREATE INDEX IF NOT EXISTS idx_payment_logs_product ON payment_logs(product);
CREATE INDEX IF NOT EXISTS idx_payment_logs_ref_id ON payment_logs(ref_id);
