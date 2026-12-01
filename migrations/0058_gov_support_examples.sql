-- ────────────────────────────────────────────────────
-- 0058_gov_support_examples.sql
-- 지원사업별 "결과물 예시보기" 기능. 설문 작성 전 사용자가 완성된 사업계획서
-- 예시를 볼 수 있게, 프로그램당 1건씩 실제 생성 파이프라인으로 만든 예시를
-- gov_support_projects에 저장한다(is_example=1, 별도 테이블을 새로 만들지
-- 않고 기존 테이블/렌더링/이미지 서빙 경로를 그대로 재사용하기 위함).
-- 예시는 전용 시스템 계정(system-gov-examples)이 소유하며, 이 계정은
-- status='suspended'·password_hash NULL·provider='system'이라 실제로 로그인할
-- 수단이 없다 — 순수하게 FK 앵커 용도다.
-- ────────────────────────────────────────────────────

ALTER TABLE gov_support_projects ADD COLUMN is_example INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_gov_support_projects_example_program
  ON gov_support_projects(program_id) WHERE is_example = 1;

INSERT OR IGNORE INTO users (id, email, name, password_hash, provider, status, credits, role)
VALUES ('system-gov-examples', 'system+gov-examples@ezlook.internal', '시스템(지원사업 예시 전용)', NULL, 'system', 'suspended', 0, 'user');
