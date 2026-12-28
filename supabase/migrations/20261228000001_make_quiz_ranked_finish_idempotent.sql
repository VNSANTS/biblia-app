-- Retry-safe ranked-game finalization.
-- A completed owner session returns its already-persisted result. The session
-- row lock serializes concurrent finish requests, and the primary key on
-- quiz_match_results.session_id remains the final duplicate-write safeguard.

DO $preflight$
BEGIN
  IF to_regprocedure('public.quiz_finish_ranked_game(uuid)') IS NULL THEN
    RAISE EXCEPTION 'public.quiz_finish_ranked_game(uuid) must exist before applying this migration';
  END IF;
  IF to_regclass('quiz_private.quiz_sessions') IS NULL
     OR to_regclass('public.quiz_match_results') IS NULL THEN
    RAISE EXCEPTION 'ranked-game tables are missing; apply the quiz rankings migration first';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.quiz_finish_ranked_game(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_session quiz_private.quiz_sessions%ROWTYPE;
  v_existing_result public.quiz_match_results%ROWTYPE;
  v_correct smallint := 0;
  v_total smallint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_session
  FROM quiz_private.quiz_sessions
  WHERE session_id = p_session_id AND user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ranked game session not found'; END IF;

  -- A repeated request after an HTTP timeout returns the committed result.
  -- Ownership is checked in the locked session lookup above.
  IF v_session.completed_at IS NOT NULL THEN
    SELECT * INTO v_existing_result
    FROM public.quiz_match_results
    WHERE session_id = p_session_id AND user_id = v_user_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'completed ranked game has no persisted result'
        USING ERRCODE = 'XX001';
    END IF;
    RETURN jsonb_build_object(
      'points', v_existing_result.points,
      'correct_answers', v_existing_result.correct_answers,
      'total_questions', v_existing_result.total_questions
    );
  END IF;

  IF v_session.expires_at <= now() THEN
    RAISE EXCEPTION 'ranked game session expired';
  END IF;
  v_total := cardinality(v_session.correct_indices)::smallint;
  IF cardinality(v_session.selected_indices) <> v_total THEN
    RAISE EXCEPTION 'all ranked game answers must be submitted';
  END IF;
  SELECT count(*)::smallint INTO v_correct
  FROM generate_subscripts(v_session.correct_indices, 1) AS subs(index_no)
  WHERE v_session.correct_indices[subs.index_no] = v_session.selected_indices[subs.index_no];

  UPDATE quiz_private.quiz_sessions SET completed_at = now()
  WHERE session_id = p_session_id;
  INSERT INTO public.quiz_match_results
    (session_id, user_id, points, correct_answers, total_questions)
  VALUES (p_session_id, v_user_id, v_correct * 10, v_correct, v_total);

  RETURN jsonb_build_object(
    'points', v_correct * 10,
    'correct_answers', v_correct,
    'total_questions', v_total
  );
END;
$function$;

ALTER FUNCTION public.quiz_finish_ranked_game(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.quiz_finish_ranked_game(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_finish_ranked_game(uuid) TO authenticated;
