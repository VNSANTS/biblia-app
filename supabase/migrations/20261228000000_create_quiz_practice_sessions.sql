-- Quiz Bíblico: sessões de prática para usuários anônimos e autenticados.
-- Não participa do ranking.
-- Preparação local: requer revisão e validação antes de qualquer aplicação remota.

DO $preflight$
BEGIN
  IF to_regclass('public.quiz_questions') IS NULL THEN
    RAISE EXCEPTION 'public.quiz_questions não existe';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    RAISE EXCEPTION 'Papéis anon, authenticated e postgres são necessários';
  END IF;
END;
$preflight$;

CREATE TABLE quiz_private.quiz_practice_sessions (
  session_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  question_ids uuid[] NOT NULL CHECK (cardinality(question_ids) = 10),
  correct_indices smallint[] NOT NULL CHECK (cardinality(correct_indices) = 10),
  selected_indices smallint[] NOT NULL DEFAULT '{}',
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 hours'),
  completed_at timestamptz,
  CHECK (array_length(correct_indices, 1) = 10),
  CHECK (cardinality(selected_indices) <= 10)
);

ALTER TABLE quiz_private.quiz_practice_sessions ENABLE ROW LEVEL SECURITY;

CREATE INDEX quiz_practice_sessions_expires_idx
  ON quiz_private.quiz_practice_sessions (expires_at);

REVOKE ALL ON quiz_private.quiz_practice_sessions
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON SCHEMA quiz_private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.quiz_begin_practice_game()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_session_id uuid := gen_random_uuid();
  v_session_token uuid := gen_random_uuid();
  v_question_ids uuid[];
  v_correct_indices smallint[];
  v_questions jsonb;
BEGIN
  -- Limpeza oportunista de sessões antigas.
  -- A limpeza ocorre apenas depois de 24 horas da expiração.
  DELETE FROM quiz_private.quiz_practice_sessions
  WHERE expires_at < now() - interval '24 hours';

  WITH selected AS (
    SELECT q.id, q.question, q.options, q.category, q.difficulty, q.reference,
           q.correct_index,
           row_number() OVER (ORDER BY random()) AS ordinal
    FROM (
      SELECT id, question, options, category, difficulty, reference, correct_index
      FROM public.quiz_questions
      WHERE status = 'published'
      ORDER BY random()
      LIMIT 10
    ) AS q
  )
  SELECT
    array_agg(s.id ORDER BY s.ordinal),
    array_agg(s.correct_index ORDER BY s.ordinal),
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'question', s.question,
        'options', s.options,
        'category', s.category,
        'difficulty', s.difficulty,
        'reference', s.reference
      ) ORDER BY s.ordinal
    )
  INTO v_question_ids, v_correct_indices, v_questions
  FROM selected AS s;

  IF coalesce(cardinality(v_question_ids), 0) <> 10 THEN
    RAISE EXCEPTION 'not enough published questions for a practice game';
  END IF;

  INSERT INTO quiz_private.quiz_practice_sessions (
    session_id, session_token, question_ids, correct_indices
  )
  VALUES (
    v_session_id, v_session_token, v_question_ids, v_correct_indices
  );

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

CREATE OR REPLACE FUNCTION public.quiz_submit_practice_answer(
  p_session_id uuid,
  p_session_token uuid,
  p_ordinal integer,
  p_selected_index smallint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_session quiz_private.quiz_practice_sessions%ROWTYPE;
  v_is_correct boolean;
BEGIN
  IF p_session_id IS NULL OR p_session_token IS NULL
     OR p_ordinal IS NULL OR p_ordinal < 1 OR p_ordinal > 10
     OR p_selected_index IS NULL OR p_selected_index < 0 OR p_selected_index > 3 THEN
    RAISE EXCEPTION 'practice answer parameters are invalid';
  END IF;

  SELECT *
  INTO v_session
  FROM quiz_private.quiz_practice_sessions
  WHERE session_id = p_session_id
    AND session_token = p_session_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'practice session not found';
  END IF;

  IF v_session.expires_at <= now() THEN
    RAISE EXCEPTION 'practice session expired';
  END IF;

  -- Permite repetir uma resposta idêntica após falha de rede,
  -- inclusive a décima resposta que concluiu a sessão.
  IF p_ordinal <= cardinality(v_session.selected_indices) THEN
    IF v_session.selected_indices[p_ordinal] <> p_selected_index THEN
      RAISE EXCEPTION 'an answered question cannot be changed';
    END IF;

    v_is_correct :=
      p_selected_index = v_session.correct_indices[p_ordinal];

    RETURN jsonb_build_object(
      'is_correct', v_is_correct,
      'completed', v_session.completed_at IS NOT NULL
    );
  END IF;

  IF v_session.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'practice session already completed';
  END IF;

  IF p_ordinal <> cardinality(v_session.selected_indices) + 1 THEN
    RAISE EXCEPTION 'answers must be submitted exactly once and in order';
  END IF;

  v_is_correct :=
    p_selected_index = v_session.correct_indices[p_ordinal];

  UPDATE quiz_private.quiz_practice_sessions
  SET selected_indices = array_append(selected_indices, p_selected_index),
      completed_at = CASE
        WHEN p_ordinal = 10 THEN now()
        ELSE NULL
      END
  WHERE session_id = p_session_id;

  RETURN jsonb_build_object(
    'is_correct', v_is_correct,
    'completed', p_ordinal = 10
  );
END;
$function$;

ALTER FUNCTION public.quiz_submit_practice_answer(uuid, uuid, integer, smallint)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION public.quiz_submit_practice_answer(uuid, uuid, integer, smallint)
  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.quiz_submit_practice_answer(uuid, uuid, integer, smallint)
  TO anon, authenticated;

COMMENT ON TABLE quiz_private.quiz_practice_sessions IS
  'Sessões de prática do quiz. Gabarito e token permanecem privados; não participam do ranking.';
