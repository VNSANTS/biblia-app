-- Depends on 20261226000000_create_quiz_manager.sql (public.quiz_questions).
-- Preparation only: do not apply without review, local PostgreSQL validation,
-- and explicit approval. No service_role credential is used by the client.

DO $preflight$
BEGIN
  IF to_regclass('public.quiz_questions') IS NULL THEN
    RAISE EXCEPTION 'Apply the reviewed quiz manager schema first: public.quiz_questions is missing';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'quiz_questions'
        AND column_name IN ('id','question','options','category','difficulty','reference','correct_index','status')) <> 8 THEN
    RAISE EXCEPTION 'public.quiz_questions has an incompatible schema for quiz rankings';
  END IF;
END;
$preflight$;

CREATE SCHEMA IF NOT EXISTS quiz_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA quiz_private FROM PUBLIC, anon, authenticated;

CREATE TABLE public.quiz_players (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  public_name text NOT NULL UNIQUE CHECK (
    length(btrim(public_name)) BETWEEN 1 AND 24 AND public_name !~ '@'
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE quiz_private.quiz_sessions (
  session_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_ids uuid[] NOT NULL CHECK (cardinality(question_ids) = 10),
  correct_indices smallint[] NOT NULL CHECK (cardinality(correct_indices) = 10),
  selected_indices smallint[] NOT NULL DEFAULT '{}',
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 hours'),
  completed_at timestamptz,
  CHECK (array_length(correct_indices, 1) = 10)
);

CREATE TABLE public.quiz_match_results (
  session_id uuid PRIMARY KEY REFERENCES quiz_private.quiz_sessions(session_id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  points smallint NOT NULL CHECK (points BETWEEN 0 AND 100 AND points % 10 = 0),
  correct_answers smallint NOT NULL CHECK (correct_answers BETWEEN 0 AND 10),
  total_questions smallint NOT NULL CHECK (total_questions = 10),
  completed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (points = correct_answers * 10)
);

CREATE INDEX quiz_match_results_user_completed_idx
  ON public.quiz_match_results (user_id, completed_at DESC);
CREATE INDEX quiz_match_results_completed_points_idx
  ON public.quiz_match_results (completed_at DESC, points DESC);

ALTER TABLE public.quiz_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_match_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_private.quiz_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY quiz_players_read_own ON public.quiz_players
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY quiz_players_update_own ON public.quiz_players
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY quiz_results_read_own ON public.quiz_match_results
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

REVOKE ALL ON public.quiz_players, public.quiz_match_results FROM PUBLIC, anon, authenticated;
-- Leituras de placar e estatísticas passam somente pelas RPCs de saída limitada.
-- Isso evita expor user_id/session_id por consultas diretas à Data API.
REVOKE ALL ON quiz_private.quiz_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA quiz_private FROM PUBLIC, anon, authenticated;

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
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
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

CREATE OR REPLACE FUNCTION public.quiz_finish_ranked_game(
  p_session_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_session quiz_private.quiz_sessions%ROWTYPE;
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
  IF v_session.completed_at IS NOT NULL THEN RAISE EXCEPTION 'ranked game session already completed'; END IF;
  IF v_session.expires_at <= now() THEN RAISE EXCEPTION 'ranked game session expired'; END IF;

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

CREATE OR REPLACE FUNCTION public.quiz_submit_ranked_answer(
  p_session_id uuid,
  p_ordinal integer,
  p_selected_index smallint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_session quiz_private.quiz_sessions%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_ordinal IS NULL OR p_ordinal < 1 OR p_ordinal > 10 OR
      p_selected_index IS NULL OR p_selected_index < 0 OR p_selected_index > 3 THEN
    RAISE EXCEPTION 'answer position or index is invalid';
  END IF;
  SELECT * INTO v_session FROM quiz_private.quiz_sessions
  WHERE session_id = p_session_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ranked game session not found'; END IF;
  IF v_session.completed_at IS NOT NULL THEN RAISE EXCEPTION 'ranked game session already completed'; END IF;
  IF v_session.expires_at <= now() THEN RAISE EXCEPTION 'ranked game session expired'; END IF;
  IF p_ordinal <= cardinality(v_session.selected_indices) THEN
    IF v_session.selected_indices[p_ordinal] <> p_selected_index THEN
      RAISE EXCEPTION 'an answered question cannot be changed';
    END IF;
    RETURN jsonb_build_object(
      'is_correct', p_selected_index = v_session.correct_indices[p_ordinal]
    );
  END IF;
  IF p_ordinal <> cardinality(v_session.selected_indices) + 1 THEN
    RAISE EXCEPTION 'answers must be submitted exactly once and in order';
  END IF;

  UPDATE quiz_private.quiz_sessions
    SET selected_indices = array_append(selected_indices, p_selected_index)
  WHERE session_id = p_session_id;
  RETURN jsonb_build_object(
    'is_correct', p_selected_index = v_session.correct_indices[p_ordinal]
  );
END;
$function$;
ALTER FUNCTION public.quiz_submit_ranked_answer(uuid, integer, smallint) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.quiz_submit_ranked_answer(uuid, integer, smallint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_submit_ranked_answer(uuid, integer, smallint) TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_get_leaderboard(p_period text DEFAULT 'general')
RETURNS TABLE (
  "position" bigint,
  public_name text,
  total_points bigint,
  correct_answers bigint,
  games_played bigint,
  perfect_games bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_period IS NULL OR p_period NOT IN ('general', 'monthly') THEN
    RAISE EXCEPTION 'unsupported ranking period';
  END IF;
  RETURN QUERY
  WITH totals AS (
    SELECT p.public_name AS player_name,
      sum(r.points)::bigint AS points_sum,
      sum(r.correct_answers)::bigint AS answers_sum,
      count(*)::bigint AS games_sum,
      count(*) FILTER (WHERE r.correct_answers = r.total_questions)::bigint AS perfect_sum
    FROM public.quiz_players AS p
    JOIN public.quiz_match_results AS r ON r.user_id = p.user_id
    WHERE p_period = 'general' OR r.completed_at >=
      (date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
    GROUP BY p.user_id, p.public_name
  ), ranked AS (
    SELECT row_number() OVER (
      ORDER BY t.points_sum DESC, t.answers_sum DESC, t.perfect_sum DESC, t.player_name ASC
    ) AS place, t.*
    FROM totals AS t
  )
  SELECT ranked.place, ranked.player_name, ranked.points_sum,
    ranked.answers_sum, ranked.games_sum, ranked.perfect_sum
  FROM ranked ORDER BY ranked.place LIMIT 100;
END;
$function$;
ALTER FUNCTION public.quiz_get_leaderboard(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.quiz_get_leaderboard(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quiz_get_leaderboard(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.quiz_get_my_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;

  WITH all_totals AS (
    SELECT r.user_id, sum(r.points)::bigint AS points_sum,
      sum(r.correct_answers)::bigint AS answers_sum,
      count(*)::bigint AS games_sum,
      count(*) FILTER (WHERE r.correct_answers = r.total_questions)::bigint AS perfect_sum
    FROM public.quiz_match_results AS r GROUP BY r.user_id
  ), monthly_totals AS (
    SELECT r.user_id, sum(r.points)::bigint AS points_sum,
      sum(r.correct_answers)::bigint AS answers_sum,
      count(*) FILTER (WHERE r.correct_answers = r.total_questions)::bigint AS perfect_sum
    FROM public.quiz_match_results AS r
    WHERE r.completed_at >= (date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
    GROUP BY r.user_id
  ), overall_rank AS (
    SELECT row_number() OVER (ORDER BY points_sum DESC, answers_sum DESC, perfect_sum DESC, p.public_name ASC) AS place,
      totals.user_id
    FROM all_totals AS totals JOIN public.quiz_players AS p ON p.user_id = totals.user_id
  ), monthly_rank AS (
    SELECT row_number() OVER (ORDER BY totals.points_sum DESC, totals.answers_sum DESC, totals.perfect_sum DESC, p.public_name ASC) AS place,
      totals.user_id
    FROM monthly_totals AS totals JOIN public.quiz_players AS p ON p.user_id = totals.user_id
  ), own_totals AS (
    SELECT coalesce(sum(r.points), 0)::bigint AS points_sum,
      coalesce(sum(r.correct_answers), 0)::bigint AS answers_sum,
      count(*)::bigint AS games_sum,
      count(*) FILTER (WHERE r.correct_answers = r.total_questions)::bigint AS perfect_sum,
      coalesce(sum(r.total_questions), 0)::bigint AS questions_sum
    FROM public.quiz_match_results AS r WHERE r.user_id = v_user_id
  ), own_month AS (
    SELECT coalesce(sum(r.points), 0)::bigint AS points_sum,
      coalesce(sum(r.correct_answers), 0)::bigint AS answers_sum,
      count(*) FILTER (WHERE r.correct_answers = r.total_questions)::bigint AS perfect_sum
    FROM public.quiz_match_results AS r
    WHERE r.user_id = v_user_id AND r.completed_at >=
      (date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
  ), history AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', recent.session_id, 'completed_at', recent.completed_at,
      'points', recent.points, 'correct_answers', recent.correct_answers,
      'total_questions', recent.total_questions
    ) ORDER BY recent.completed_at DESC), '[]'::jsonb) AS items
    FROM (SELECT * FROM public.quiz_match_results WHERE user_id = v_user_id
      ORDER BY completed_at DESC LIMIT 300) AS recent
  )
  SELECT jsonb_build_object(
    'public_name', p.public_name,
    'total_points', own.points_sum,
    'games_played', own.games_sum,
    'correct_answers', own.answers_sum,
    'accuracy_percent', CASE WHEN own.questions_sum = 0 THEN 0
      ELSE round(own.answers_sum::numeric * 100 / own.questions_sum)::integer END,
    'perfect_games', own.perfect_sum,
    'overall_rank', (SELECT place FROM overall_rank WHERE user_id = v_user_id),
    'monthly_rank', (SELECT place FROM monthly_rank WHERE user_id = v_user_id),
    'monthly_points', own_month.points_sum,
    'monthly_correct_answers', own_month.answers_sum,
    'monthly_perfect_games', own_month.perfect_sum,
    'history', history.items
  ) INTO v_result
  FROM own_totals AS own CROSS JOIN own_month CROSS JOIN history
  LEFT JOIN public.quiz_players AS p ON p.user_id = v_user_id;

  RETURN v_result;
END;
$function$;
ALTER FUNCTION public.quiz_get_my_stats() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.quiz_get_my_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_get_my_stats() TO authenticated;

COMMENT ON TABLE public.quiz_players IS
  'Apelido público e não sensível usado nos rankings; não contém e-mail nem metadados de autenticação.';
COMMENT ON TABLE public.quiz_match_results IS
  'Resultados calculados pela função quiz_finish_ranked_game; clientes autenticados só leem suas próprias linhas.';
COMMENT ON TABLE quiz_private.quiz_sessions IS
  'Sessões temporárias e chaves de resposta inacessíveis pela Data API.';
