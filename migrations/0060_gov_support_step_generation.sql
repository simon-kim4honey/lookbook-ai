-- ────────────────────────────────────────────────────
-- 0060_gov_support_step_generation.sql
-- 0059에서 도입한 waitUntil 백그라운드 생성 방식이, Cloudflare Workers 실시간
-- 로그에서 "waitUntil() tasks did not complete within the allowed time after
-- invocation end and have been cancelled" 경고와 함께 응답 전송 약 30초 뒤 통째로
-- 취소되는 것으로 확인됨(실사용자 리포트 + 로그 직접 확인) — waitUntil-연장 실행은
-- 이 플랫폼에서 멀티분 단위 AI 파이프라인에 쓸 수 없다.
--
-- 그래서 생성 전체를 "한 번에 끝나는 작은 단계"들로 쪼개 클라이언트 폴링 요청
-- 자체가 매번 다음 단계 하나를 동기적으로 실행하고 응답하는 방식으로 전환한다
-- (waitUntil 미사용). generation_progress: 단계 목록/현재 위치/지금까지 만든 부분
-- 결과/재시도 횟수/락을 담은 JSON — 매 단계마다 갱신해서, 중간에 요청이 끊기거나
-- Worker가 재시작돼도 다음 폴링이 정확히 이어받아 계속 진행할 수 있게 한다.
-- ────────────────────────────────────────────────────

ALTER TABLE gov_support_projects ADD COLUMN generation_progress TEXT;
