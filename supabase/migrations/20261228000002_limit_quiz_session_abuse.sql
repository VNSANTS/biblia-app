-- Server-side authenticated session caps and bounded explicit cleanup.
-- Anonymous practice intentionally remains callable for online compatibility;
-- a trustworthy edge/gateway rate limiter is not available in this SQL contract.

DO $preflight$
BEGIN
  IF to_regclass('quiz_private.quiz_practice_sessions') IS NULL
     OR to_regclass('quiz_private.quiz_sessions') IS NULL
     OR to_regclass('public.quiz_match_results') IS NULL THEN
    RAISE EXCEPTION 'quiz practice/ranking session tables must exist first';
  END IF;
  IF to_regprocedure('public.quiz_begin_practice_game()') IS NULL
     OR to_regprocedure('public.quiz_begin_ranked_game()') IS NULL THEN
    RAISE EXCEPTION 'quiz session begin RPCs must exist first';
  END IF;
END;
$preflight$;

ALTER TABLE quiz_private.quiz_practice_sessions
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS quiz_practice_sessions_user_active_idx
  ON quiz_private.quiz_practice_sessions (user_id, expires_at)
  WHERE user_id IS NOT NULL AND completed_at IS NULL;

CREATE INDEX IF NOT EXISTS quiz_ranked_sessions_user_active_idx
  ON quiz_private.quiz_sessions (user_id, expires_at)
  WHERE completed_at IS NULL;

CREATE INDEX IF NOT EXISTS quiz_ranked_sessions_expired_idx
  ON quiz_private.quiz_sessions (expires_at)
  WHERE completed_at IS NULL;

CREATE OR REPLACE FUNCTION public.quiz_begin_practice_game()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_session_id uuid := gen_random_uuid();
  v_session_token uuid := gen_random_uuid();
  v_question_ids uuid[];
  v_correct_indices smallint[];
  v_questions jsonb;
  v_active_count integer;
BEGIN
  IF v_user_id IS NOT NULL THEN
    -- One transaction-scoped lock per account serializes concurrent begins.
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('quiz:practice:' || v_user_id::text, 0)
    );
    SELECT count(*) INTO v_active_count
    FROM quiz_private.quiz_practice_sessions AS session
    WHERE session.user_id = v_user_id
      AND session.completed_at IS NULL
      AND session.expires_at > pg_catalog.now();
    IF v_active_count >= 2 THEN
      RAISE EXCEPTION 'maximum active practice sessions reached'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  WITH selected AS (
    SELECT q.id, q.question, q.options, q.category, q.difficulty, q.reference,
           q.correct_index, row_number() OVER (ORDER BY random()) AS ordinal
    FROM (
      SELECT id, question, options, category, difficulty, reference, correct_index
      FROM public.quiz_questions
      WHERE status = 'published'
      ORDER BY random()
      LIMIT 10
    ) AS q
  )
  SELECT array_agg(s.id ORDER BY s.ordinal),
         array_agg(s.correct_index ORDER BY s.ordinal),
         jsonb_agg(jsonb_build_object(
           'id', s.id, 'question', s.question, 'options', s.options,
           'category', s.category, 'difficulty', s.difficulty, 'reference', s.reference
         ) ORDER BY s.ordinal)
  INTO v_question_ids, v_correct_indices, v_questions
  FROM selected AS s;

  IF coalesce(cardinality(v_question_ids), 0) <> 10 THEN
    RAISE EXCEPTION 'not enough published questions for a practice game';
  END IF;

  INSERT INTO quiz_private.quiz_practice_sessions
    (session_id, session_token, user_id, question_ids, correct_indices)
  VALUES
    (v_session_id, v_session_token, v_user_id, v_question_ids, v_correct_indices);

  RETURN jsonb_build_object(
    'session_id', v_session_id,
    'session_token', v_session_token,
    'questions', v_questions
  );
END;
$function$;

ALTER FUNCTION public.quiz_begin_practice_game() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.quiz_begin_practice_game() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quiz_begin_practice_game() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.quiz_begin_ranked_game()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_session_id uuid := gen_random_uuid();
  v_question_ids uuid[];
  v_correct_indices smallint[];
  v_questions jsonb;
  v_active_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;

  -- Separate lock namespace from practice; no lock ordering/cross-user cycle.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('quiz:ranked:' || v_user_id::text, 0)
  );
  SELECT count(*) INTO v_active_count
  FROM quiz_private.quiz_sessions AS session
  WHERE session.user_id = v_user_id
    AND session.completed_at IS NULL
    AND session.expires_at > pg_catalog.now();
  IF v_active_count >= 1 THEN
    RAISE EXCEPTION 'maximum active ranked sessions reached'
      USING ERRCODE = 'P0001';
  END IF;

  WITH picked AS (
    SELECT q.id, q.question, q.options, q.category, q.difficulty, q.reference,
           row_number() OVER (ORDER BY random()) AS ordinal
    FROM (
      SELECT id, question, options, category, difficulty, reference, correct_index
      FROM public.quiz_questions
      WHERE status = 'published'
      ORDER BY random()
      LIMIT 10
    ) AS q
  )
  SELECT array_agg(p.id ORDER BY p.ordinal),
         array_agg(q.correct_index ORDER BY p.ordinal),
         jsonb_agg(jsonb_build_object(
           'id', p.id, 'question', p.question, 'options', p.options,
           'category', p.category, 'difficulty', p.difficulty, 'reference', p.reference
         ) ORDER BY p.ordinal)
  INTO v_question_ids, v_correct_indices, v_questions
  FROM picked AS p
  JOIN public.quiz_questions AS q ON q.id = p.id;

  IF coalesce(cardinality(v_question_ids), 0) <> 10 THEN
    RAISE EXCEPTION 'not enough published questions for a ranked game';
  END IF;

  INSERT INTO quiz_private.quiz_sessions (session_id, user_id, question_ids, correct_indices)
  VALUES (v_session_id, v_user_id, v_question_ids, v_correct_indices);

  INSERT INTO public.quiz_players (user_id, public_name)
  VALUES (
    v_user_id,
    'Jogador-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN jsonb_build_object('session_id', v_session_id, 'questions', v_questions);
END;
$function$;

ALTER FUNCTION public.quiz_begin_ranked_game() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.quiz_begin_ranked_game() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_begin_ranked_game() TO authenticated;

-- Bounded maintenance helper. It is not called by session creation and never
-- removes ranked sessions with a persisted result. A deployment scheduler may
-- invoke it periodically; no scheduler is assumed or installed by this migration.
CREATE OR REPLACE FUNCTION public.quiz_cleanup_expired_sessions(p_batch_size integer DEFAULT 500)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_practice_deleted integer := 0;
  v_ranked_deleted integer := 0;
BEGIN
  IF p_batch_size < 1 OR p_batch_size > 10000 THEN
    RAISE EXCEPTION 'batch size must be between 1 and 10000';
  END IF;

  WITH stale AS (
    SELECT session_id
    FROM quiz_private.quiz_practice_sessions
    WHERE expires_at < pg_catalog.now() - interval '24 hours'
    ORDER BY expires_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_batch_size
  )
  DELETE FROM quiz_private.quiz_practice_sessions AS session
  USING stale WHERE session.session_id = stale.session_id;
  GET DIAGNOSTICS v_practice_deleted = ROW_COUNT;

  WITH stale AS (
    SELECT session.session_id
    FROM quiz_private.quiz_sessions AS session
    WHERE session.completed_at IS NULL
      AND session.expires_at < pg_catalog.now() - interval '24 hours'
      AND NOT EXISTS (
        SELECT 1 FROM public.quiz_match_results AS result
        WHERE result.session_id = session.session_id
      )
    ORDER BY session.expires_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_batch_size
  )
  DELETE FROM quiz_private.quiz_sessions AS session
  USING stale WHERE session.session_id = stale.session_id;
  GET DIAGNOSTICS v_ranked_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'practice_deleted', v_practice_deleted,
    'ranked_deleted', v_ranked_deleted
  );
END;
$function$;

ALTER FUNCTION public.quiz_cleanup_expired_sessions(integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.quiz_cleanup_expired_sessions(integer) FROM PUBLIC, anon, authenticated;
