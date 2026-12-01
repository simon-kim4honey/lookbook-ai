-- ────────────────────────────────────────────────────
-- 0059_gov_support_async_generation.sql
-- 사업계획서 생성(위저드 "생성하기" + 관리자 예시 생성)을 동기 응답 대기 방식에서
-- 비동기(백그라운드 실행 + 클라이언트 폴링) 방식으로 전환. AI 섹션 생성 + 이미지
-- 생성이 Cloudflare 엣지의 고정 응답 대기시간(약 100초, 524 Origin Time-out)을
-- 넘기는 경우가 실사용자 리포트로 확인됨 — 응답을 기다리지 않고 바로 접수한 뒤
-- status('generating' → 'generated'/'failed')를 클라이언트가 주기적으로 조회한다.
-- generation_error: 실패 시 원인 메시지(폴링 화면에 표시).
-- ────────────────────────────────────────────────────

ALTER TABLE gov_support_projects ADD COLUMN generation_error TEXT;
