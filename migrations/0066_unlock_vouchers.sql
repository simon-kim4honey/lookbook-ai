-- ────────────────────────────────────────────────────
-- 0066_unlock_vouchers.sql
-- 2026-12-04 사용자 지시 — "사업계획서 생성"과 "작성팁 동영상강의"를 둘 다
-- 구매하고 싶은 고객을 위한 세트 상품(고정가: 일반 150,000원 / BFM회원
-- 120,000원). 세트 상품을 구매하면 두 상품 각각에 쓸 수 있는 "이용권"을
-- 1개씩 지급하고, 사용자는 나중에(사업계획서 초안을 만든 뒤, 혹은 동영상강의
-- 구매 시점에) 원하는 때 따로 사용한다 — 같은 순간에 둘 다 확정될 필요가 없다.
-- ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS unlock_vouchers (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL,
  product         TEXT NOT NULL,                 -- 'gov_support_unlock' | 'video_course_unlock'
  status          TEXT NOT NULL DEFAULT 'unused', -- 'unused' | 'used' | 'revoked'
  source_order_id TEXT NOT NULL,                 -- 이 이용권을 발급한 세트 상품 결제 order_id
  used_ref_id     TEXT,                          -- gov_support_unlock: 어떤 프로젝트에 썼는지
  used_at         DATETIME,
  created_at      DATETIME DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_unlock_vouchers_user_product_status ON unlock_vouchers(user_id, product, status);
CREATE INDEX IF NOT EXISTS idx_unlock_vouchers_source_order_id ON unlock_vouchers(source_order_id);
