-- 리뷰 작성 후 20% 크레딧 환급 — 결제 1건당 리뷰 보상 신청/판정 이력.
-- status: pending(판정 전, 실사용 없음) | approved(AI가 실사용 후기로 인정 → 크레딧 지급 완료) | rejected(후기로 인정되지 않음, 재시도 가능)
CREATE TABLE IF NOT EXISTS review_rewards (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        TEXT NOT NULL,
  order_id       TEXT NOT NULL,
  payment_amount INTEGER NOT NULL,
  reward_credits INTEGER NOT NULL,
  review_url     TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  ai_reason      TEXT,
  created_at     DATETIME DEFAULT (datetime('now')),
  reviewed_at    DATETIME,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_review_rewards_user_id  ON review_rewards(user_id);
CREATE INDEX IF NOT EXISTS idx_review_rewards_order_id ON review_rewards(order_id);
-- 같은 결제에 대해 "승인"은 단 한 번만 — 거절된 시도는 재시도를 위해 여러 건 허용.
CREATE UNIQUE INDEX IF NOT EXISTS idx_review_rewards_order_approved
  ON review_rewards(order_id) WHERE status = 'approved';
