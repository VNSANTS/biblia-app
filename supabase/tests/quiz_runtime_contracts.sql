-- Behavioral contract tests for the locally prepared quiz database.
-- Uses synthetic identities/questions and rolls every data change back.
-- Run with psql -X -v ON_ERROR_STOP=1 against a disposable local database.

BEGIN;

SELECT set_config('quiz_audit.user_a', gen_random_uuid()::text, true) IS NOT NULL;
SELECT set_config('quiz_audit.user_b', gen_random_uuid()::text, true) IS NOT NULL;
SELECT set_config('quiz_audit.user_unconfirmed', gen_random_uuid()::text, true) IS NOT NULL;
SELECT set_config('quiz_audit.expired_ranked_with_result', gen_random_uuid()::text, true) IS NOT NULL;
SELECT set_config('quiz_audit.active_ranked_without_result', gen_random_uuid()::text, true) IS NOT NULL;

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES
  (current_setting('quiz_audit.user_a')::uuid, 'lusilvafs@gmail.com', now()),
  (current_setting('quiz_audit.user_b')::uuid, 'quiz-audit-b@example.invalid', now()),
  (current_setting('quiz_audit.user_unconfirmed')::uuid, 'lu_silvafsa@hotmail.com', NULL);

INSERT INTO public.quiz_questions
  (legacy_id, question, options, correct_index, explanation, reference, category, difficulty, status)
SELECT
  'quiz-audit-runtime-' || n::text,
  'Pergunta sintética de validação ' || n::text,
  jsonb_build_array('Opção A', 'Opção B', 'Opção C', 'Opção D'),
  1,
  'Conteúdo sintético para teste local.',
  'Referência sintética',
  'Validação local',
  'easy',
  'published'
FROM generate_series(1, 10) AS n;

INSERT INTO quiz_private.quiz_sessions
  (session_id, user_id, question_ids, correct_indices, started_at, expires_at)
SELECT current_setting('quiz_audit.expired_ranked_with_result')::uuid,
       current_setting('quiz_audit.user_unconfirmed')::uuid,
       array_agg(id ORDER BY id), array_fill(1::smallint, ARRAY[10]),
       now() - interval '3 days', now() - interval '2 days'
FROM public.quiz_questions WHERE legacy_id LIKE 'quiz-audit-runtime-%';
INSERT INTO quiz_private.quiz_sessions
  (session_id, user_id, question_ids, correct_indices, started_at, expires_at)
SELECT current_setting('quiz_audit.active_ranked_without_result')::uuid,
       current_setting('quiz_audit.user_unconfirmed')::uuid,
       array_agg(id ORDER BY id), array_fill(1::smallint, ARRAY[10]),
       now(), now() + interval '1 day'
FROM public.quiz_questions WHERE legacy_id LIKE 'quiz-audit-runtime-%';
INSERT INTO public.quiz_match_results
  (session_id, user_id, points, correct_answers, total_questions)
VALUES
  (current_setting('quiz_audit.expired_ranked_with_result')::uuid,
   current_setting('quiz_audit.user_unconfirmed')::uuid, 100, 10, 10);

SET LOCAL ROLE quiz_maintenance;
DO $maintenance_visibility$
DECLARE
  v_visible_expired integer;
  v_visible_active integer;
  v_visible_results integer;
BEGIN
  SELECT count(*) INTO v_visible_expired
  FROM quiz_private.quiz_sessions
  WHERE session_id = current_setting('quiz_audit.expired_ranked_with_result')::uuid;
  SELECT count(*) INTO v_visible_active
  FROM quiz_private.quiz_sessions
  WHERE session_id = current_setting('quiz_audit.active_ranked_without_result')::uuid;
  SELECT count(*) INTO v_visible_results
  FROM public.quiz_match_results
  WHERE session_id = current_setting('quiz_audit.expired_ranked_with_result')::uuid;
  IF v_visible_expired <> 1 OR v_visible_active <> 0 OR v_visible_results <> 1 THEN
    RAISE EXCEPTION 'maintenance RLS visibility is broader or narrower than cleanup requires';
  END IF;
END;
$maintenance_visibility$;
RESET ROLE;

-- Anonymous users can read both leaderboards, but cannot use ranked RPCs or
-- write results directly. The leaderboard output stays limited to public data.
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true) IS NOT NULL;
DO $anon_contract$
DECLARE
  v_count integer;
  v_denied boolean;
BEGIN
  SELECT count(*) INTO v_count FROM public.quiz_get_leaderboard('general');
  IF v_count < 0 THEN RAISE EXCEPTION 'unreachable leaderboard count'; END IF;
  SELECT count(*) INTO v_count FROM public.quiz_get_leaderboard('monthly');
  IF v_count < 0 THEN RAISE EXCEPTION 'unreachable monthly leaderboard count'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_begin_ranked_game();
  EXCEPTION WHEN insufficient_privilege THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon unexpectedly began a ranked game'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_submit_ranked_answer(gen_random_uuid(), 1, 0::smallint);
  EXCEPTION WHEN insufficient_privilege THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon unexpectedly submitted a ranked answer'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_finish_ranked_game(gen_random_uuid());
  EXCEPTION WHEN insufficient_privilege THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon unexpectedly finished a ranked game'; END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.quiz_match_results
      (session_id, user_id, points, correct_answers, total_questions)
    VALUES (gen_random_uuid(), gen_random_uuid(), 0, 0, 10);
  EXCEPTION WHEN insufficient_privilege THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'anon unexpectedly inserted a ranked result'; END IF;
END;
$anon_contract$;
RESET ROLE;

-- The authenticated role without a verified auth.uid() cannot use competitive
-- functions, even though it has EXECUTE on the RPCs.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '', true) IS NOT NULL;
DO $missing_identity$
DECLARE
  v_denied boolean;
BEGIN
  v_denied := false;
  BEGIN
    PERFORM public.quiz_begin_ranked_game();
  EXCEPTION WHEN SQLSTATE '28000' THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'ranked begin accepted a missing identity'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_submit_ranked_answer(gen_random_uuid(), 1, 0::smallint);
  EXCEPTION WHEN SQLSTATE '28000' THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'ranked submit accepted a missing identity'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_finish_ranked_game(gen_random_uuid());
  EXCEPTION WHEN SQLSTATE '28000' THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'ranked finish accepted a missing identity'; END IF;
END;
$missing_identity$;

-- Admin authorization is derived from auth.uid(), the database allowlist, and
-- confirmed email. The list RPC omits correct_index; the single-question RPC
-- returns it only to the authorized synthetic administrator.
SELECT set_config('request.jwt.claim.sub', current_setting('quiz_audit.user_a'), true) IS NOT NULL;
DO $admin_contract$
DECLARE
  v_question_id uuid;
  v_list_has_key boolean;
  v_admin_record jsonb;
  v_denied boolean := false;
BEGIN
  SELECT listed.id INTO v_question_id
  FROM public.quiz_admin_list_questions(NULL, NULL, NULL) AS listed
  WHERE listed.legacy_id = 'quiz-audit-runtime-1';
  SELECT EXISTS (
    SELECT 1 FROM public.quiz_admin_list_questions(NULL, NULL, NULL) AS listed
    WHERE to_jsonb(listed) ? 'correct_index'
  ) INTO v_list_has_key;
  IF v_list_has_key THEN RAISE EXCEPTION 'admin list RPC exposed answer key'; END IF;
  v_admin_record := public.quiz_admin_get_question(v_question_id);
  IF (v_admin_record->>'correct_index')::integer <> 1 THEN
    RAISE EXCEPTION 'authorized admin did not receive expected answer key';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', current_setting('quiz_audit.user_b'), true);
  BEGIN
    PERFORM public.quiz_admin_get_question(v_question_id);
  EXCEPTION WHEN SQLSTATE '42501' THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'ordinary user accessed admin answer-key RPC'; END IF;

  v_denied := false;
  PERFORM set_config('request.jwt.claim.sub', current_setting('quiz_audit.user_unconfirmed'), true);
  BEGIN
    PERFORM public.quiz_admin_get_question(v_question_id);
  EXCEPTION WHEN SQLSTATE '42501' THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'unconfirmed allowlisted identity accessed admin RPC'; END IF;
END;
$admin_contract$;

-- Synthetic JWT subject A may keep one active ranked session. A second call is
-- rejected here; genuine competing calls are covered by the Node/psql harness.
SELECT set_config('request.jwt.claim.sub', current_setting('quiz_audit.user_a'), true) IS NOT NULL;
SELECT set_config('quiz_audit.ranked_one', public.quiz_begin_ranked_game()::text, true) IS NOT NULL;
DO $ranked_begin$
DECLARE
  v_one jsonb := current_setting('quiz_audit.ranked_one')::jsonb;
  v_has_key boolean;
  v_denied boolean := false;
BEGIN
  IF jsonb_array_length(v_one->'questions') <> 10 THEN
    RAISE EXCEPTION 'ranked begin did not return exactly ten questions';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_one->'questions') AS item(question)
    WHERE item.question ? 'correct_index' OR item.question ? 'correct'
  ) INTO v_has_key;
  IF v_has_key THEN RAISE EXCEPTION 'ranked begin exposed answer key'; END IF;
  BEGIN
    PERFORM public.quiz_begin_ranked_game();
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_denied := true;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'ranked begin exceeded the active-session cap'; END IF;
END;
$ranked_begin$;

-- Owner isolation: user B cannot finish user A's session.
SELECT set_config('request.jwt.claim.sub', current_setting('quiz_audit.user_b'), true) IS NOT NULL;
DO $owner_isolation$
DECLARE
  v_session uuid := (current_setting('quiz_audit.ranked_one')::jsonb->>'session_id')::uuid;
  v_denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.quiz_finish_ranked_game(v_session);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'ranked game session not found' THEN v_denied := true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'another user finalized the session'; END IF;
END;
$owner_isolation$;

-- User A answers sequentially, an identical retry is idempotent, a changed
-- retry and an out-of-order answer are rejected, and repeated finish returns
-- the same persisted result without adding another row.
SELECT set_config('request.jwt.claim.sub', current_setting('quiz_audit.user_a'), true) IS NOT NULL;
DO $ranked_answers$
DECLARE
  v_session uuid := (current_setting('quiz_audit.ranked_one')::jsonb->>'session_id')::uuid;
  v_reply jsonb;
  v_denied boolean;
  v_first_finish jsonb;
  v_retry_finish jsonb;
  v_ordinal integer;
BEGIN
  v_denied := false;
  BEGIN
    PERFORM public.quiz_submit_ranked_answer(v_session, 2, 1::smallint);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'answers must be submitted exactly once and in order' THEN v_denied := true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'out-of-order answer was accepted'; END IF;

  v_reply := public.quiz_submit_ranked_answer(v_session, 1, 1::smallint);
  IF v_reply->>'is_correct' <> 'true' THEN RAISE EXCEPTION 'correct answer was not validated'; END IF;
  v_reply := public.quiz_submit_ranked_answer(v_session, 1, 1::smallint);
  IF v_reply->>'is_correct' <> 'true' THEN RAISE EXCEPTION 'identical answer retry changed result'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_submit_ranked_answer(v_session, 1, 0::smallint);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'an answered question cannot be changed' THEN v_denied := true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'changed answer retry was accepted'; END IF;

  FOR v_ordinal IN 2..10 LOOP
    v_reply := public.quiz_submit_ranked_answer(v_session, v_ordinal, 1::smallint);
  END LOOP;
  v_first_finish := public.quiz_finish_ranked_game(v_session);
  v_retry_finish := public.quiz_finish_ranked_game(v_session);
  IF v_first_finish IS DISTINCT FROM v_retry_finish THEN
    RAISE EXCEPTION 'finish retry did not return the identical persisted result';
  END IF;
  IF v_first_finish->>'points' <> '100'
     OR v_first_finish->>'correct_answers' <> '10'
     OR v_first_finish->>'total_questions' <> '10' THEN
    RAISE EXCEPTION 'server-calculated ranked score is incorrect';
  END IF;
  PERFORM set_config('quiz_audit.finish_result', v_first_finish::text, true);
END;
$ranked_answers$;

-- Private statistics are account-scoped; the synthetic second account has no
-- results from user A. The public leaderboard remains callable anonymously.
SELECT set_config('request.jwt.claim.sub', current_setting('quiz_audit.user_b'), true) IS NOT NULL;
DO $stats_isolation$
DECLARE
  v_stats jsonb := public.quiz_get_my_stats();
BEGIN
  IF coalesce((v_stats->>'total_points')::bigint, 0) <> 0 THEN
    RAISE EXCEPTION 'individual stats leaked another account result';
  END IF;
END;
$stats_isolation$;
RESET ROLE;
DO $persisted_ranked_result$
DECLARE
  v_session uuid := (current_setting('quiz_audit.ranked_one')::jsonb->>'session_id')::uuid;
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.quiz_match_results WHERE session_id = v_session;
  IF v_count <> 1 THEN RAISE EXCEPTION 'finish retry created duplicate ranked results'; END IF;
END;
$persisted_ranked_result$;

-- Anonymous practice accepts a bearer session, exposes no answer key, rejects
-- invalid/reordered/mutated answers, accepts identical retries, and never writes
-- to the competitive result table. Its direct RPC is protected by the same
-- trusted-origin quota as any other PostgREST entry point.
DO $anonymous_rate_privileges$
BEGIN
  IF has_table_privilege('anon', 'quiz_private.quiz_anon_practice_rate_limits', 'SELECT')
     OR has_table_privilege('anon', 'quiz_private.quiz_rate_limit_secret', 'SELECT') THEN
    RAISE EXCEPTION 'anonymous role can read private rate-limit data';
  END IF;
  IF has_function_privilege('anon', 'quiz_private.quiz_fingerprint_practice_origin(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anonymous role can call private origin fingerprint helper';
  END IF;
  IF NOT has_table_privilege('quiz_maintenance', 'quiz_private.quiz_anon_practice_rate_limits', 'DELETE')
     OR NOT has_table_privilege('quiz_maintenance', 'quiz_private.quiz_anon_practice_rate_limits', 'UPDATE')
     OR has_table_privilege('quiz_maintenance', 'public.quiz_match_results', 'INSERT')
     OR has_table_privilege('quiz_maintenance', 'public.quiz_match_results', 'UPDATE') THEN
    RAISE EXCEPTION 'quiz maintenance role has missing or excessive table privileges';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
    WHERE rolname = 'quiz_maintenance' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'quiz maintenance role is not restricted as expected';
  END IF;
END;
$anonymous_rate_privileges$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true) IS NOT NULL;
SELECT set_config('request.headers', '{"cf-connecting-ip":"198.51.100.41","x-forwarded-for":"203.0.113.99","x-real-ip":"203.0.113.99"}', true) IS NOT NULL;
SELECT set_config('quiz_audit.practice_one', public.quiz_begin_practice_game()::text, true) IS NOT NULL;
SELECT set_config('request.headers', '{"cf-connecting-ip":"198.51.100.41","x-forwarded-for":"192.0.2.99","x-real-ip":"192.0.2.99"}', true) IS NOT NULL;
SELECT set_config('quiz_audit.practice_two', public.quiz_begin_practice_game()::text, true) IS NOT NULL;
DO $anonymous_rate_limit$
DECLARE
  v_denied boolean := false;
  v_index integer;
BEGIN
  -- Existing calls count toward the same platform-origin bucket. A changed
  -- browser-controlled forwarding header does not create another identity.
  FOR v_index IN 1..8 LOOP
    PERFORM public.quiz_begin_practice_game();
  END LOOP;
  BEGIN
    PERFORM public.quiz_begin_practice_game();
  EXCEPTION WHEN SQLSTATE 'PT429' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'anonymous practice accepted an eleventh start in one quota window';
  END IF;
END;
$anonymous_rate_limit$;

SELECT set_config('request.headers', '{"x-forwarded-for":"198.51.100.42","x-real-ip":"198.51.100.42"}', true) IS NOT NULL;
DO $anonymous_missing_origin$
DECLARE
  v_denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.quiz_begin_practice_game();
  EXCEPTION WHEN SQLSTATE 'PT400' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'anonymous practice accepted a browser-controlled origin without trusted platform header';
  END IF;
END;
$anonymous_missing_origin$;

SELECT set_config('request.headers', '{"cf-connecting-ip":"not-an-ip"}', true) IS NOT NULL;
DO $anonymous_invalid_origin$
DECLARE
  v_denied boolean := false;
BEGIN
  BEGIN
    PERFORM public.quiz_begin_practice_game();
  EXCEPTION WHEN SQLSTATE 'PT400' THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'anonymous practice accepted malformed trusted origin';
  END IF;
END;
$anonymous_invalid_origin$;

SELECT set_config('request.headers', '{"cf-connecting-ip":"198.51.100.41"}', true) IS NOT NULL;
DO $practice_contract$
DECLARE
  v_payload jsonb := current_setting('quiz_audit.practice_one')::jsonb;
  v_two jsonb := current_setting('quiz_audit.practice_two')::jsonb;
  v_session uuid := (current_setting('quiz_audit.practice_one')::jsonb->>'session_id')::uuid;
  v_token uuid := (current_setting('quiz_audit.practice_one')::jsonb->>'session_token')::uuid;
  v_reply jsonb;
  v_has_key boolean;
  v_denied boolean;
  v_ordinal integer;
BEGIN
  IF jsonb_array_length(v_payload->'questions') <> 10 THEN
    RAISE EXCEPTION 'practice begin did not return exactly ten questions';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_payload->'questions') AS item(question)
    WHERE item.question ? 'correct_index' OR item.question ? 'correct'
  ) INTO v_has_key;
  IF v_has_key THEN RAISE EXCEPTION 'practice begin exposed answer key'; END IF;
  IF v_payload->>'session_id' = v_two->>'session_id' THEN
    RAISE EXCEPTION 'repeated practice begins returned the same session unexpectedly';
  END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_submit_practice_answer(v_session, gen_random_uuid(), 1, 1::smallint);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'practice session not found' THEN v_denied := true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'practice accepted an invalid token'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_submit_practice_answer(v_session, v_token, 2, 1::smallint);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'answers must be submitted exactly once and in order' THEN v_denied := true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'practice accepted an out-of-order answer'; END IF;

  v_reply := public.quiz_submit_practice_answer(v_session, v_token, 1, 1::smallint);
  IF v_reply->>'is_correct' <> 'true' OR v_reply->>'completed' <> 'false' THEN
    RAISE EXCEPTION 'practice first answer result is incorrect';
  END IF;
  v_reply := public.quiz_submit_practice_answer(v_session, v_token, 1, 1::smallint);
  IF v_reply->>'is_correct' <> 'true' THEN RAISE EXCEPTION 'practice identical retry failed'; END IF;

  v_denied := false;
  BEGIN
    PERFORM public.quiz_submit_practice_answer(v_session, v_token, 1, 0::smallint);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'an answered question cannot be changed' THEN v_denied := true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'practice accepted a changed answer'; END IF;

  FOR v_ordinal IN 2..10 LOOP
    v_reply := public.quiz_submit_practice_answer(v_session, v_token, v_ordinal, 1::smallint);
  END LOOP;
  IF v_reply->>'completed' <> 'true' THEN RAISE EXCEPTION 'tenth practice answer did not complete session'; END IF;
  v_reply := public.quiz_submit_practice_answer(v_session, v_token, 10, 1::smallint);
  IF v_reply->>'completed' <> 'true' OR v_reply->>'is_correct' <> 'true' THEN
    RAISE EXCEPTION 'post-completion practice retry did not return persisted answer';
  END IF;
END;
$practice_contract$;
RESET ROLE;

DO $practice_not_ranked$
DECLARE
  v_practice_session uuid := (current_setting('quiz_audit.practice_one')::jsonb->>'session_id')::uuid;
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.quiz_match_results WHERE session_id = v_practice_session;
  IF v_count <> 0 THEN RAISE EXCEPTION 'practice session entered competitive results'; END IF;
END;
$practice_not_ranked$;

ROLLBACK;
