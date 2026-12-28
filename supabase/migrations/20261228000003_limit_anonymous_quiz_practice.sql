-- Anonymous practice quota, enforced inside the existing RPC so direct
-- PostgREST calls and older clients cannot bypass it.
-- Origin is accepted only from the Supabase platform's cf-connecting-ip
-- request header. Browser-provided x-forwarded-for/x-real-ip are ignored.
-- Policy: 10 starts per origin in a rolling fixed 15-minute window. The
-- database stores only a keyed HMAC fingerprint; stale fingerprints are
-- eligible for removal 24 hours after their last use.

DO $preflight$
BEGIN
  IF to_regprocedure('public.quiz_begin_practice_game()') IS NULL
     OR to_regclass('quiz_private.quiz_practice_sessions') IS NULL
     OR to_regclass('quiz_private.quiz_sessions') IS NULL
     OR to_regclass('public.quiz_match_results') IS NULL THEN
    RAISE EXCEPTION 'quiz session migrations must be applied before anonymous practice hardening';
  END IF;
END;
$preflight$;

CREATE SCHEMA IF NOT EXISTS extensions AUTHORIZATION postgres;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE quiz_private.quiz_rate_limit_secret (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  hmac_key bytea NOT NULL CHECK (octet_length(hmac_key) = 32),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
ALTER TABLE quiz_private.quiz_rate_limit_secret OWNER TO postgres;
INSERT INTO quiz_private.quiz_rate_limit_secret (singleton, hmac_key)
VALUES (true, pg_catalog.decode(
  pg_catalog.replace(
    pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text,
    '-', ''
  ),
  'hex'
))
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE quiz_private.quiz_anon_practice_rate_limits (
  origin_fingerprint bytea PRIMARY KEY CHECK (octet_length(origin_fingerprint) = 32),
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count BETWEEN 1 AND 10),
  last_seen_at timestamptz NOT NULL
);
ALTER TABLE quiz_private.quiz_anon_practice_rate_limits OWNER TO postgres;
ALTER TABLE quiz_private.quiz_anon_practice_rate_limits ENABLE ROW LEVEL SECURITY;
CREATE INDEX quiz_anon_practice_rate_limits_retention_idx
  ON quiz_private.quiz_anon_practice_rate_limits (last_seen_at);
REVOKE ALL ON quiz_private.quiz_rate_limit_secret FROM PUBLIC, anon, authenticated;
REVOKE ALL ON quiz_private.quiz_anon_practice_rate_limits FROM PUBLIC, anon, authenticated;

-- Resolve pgcrypto's actual installed schema from pg_extension metadata.
-- This supports existing projects where pgcrypto was installed outside
-- `extensions`, without moving or replacing that extension.
CREATE OR REPLACE FUNCTION quiz_private.quiz_fingerprint_practice_origin(p_origin text)
RETURNS bytea
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_extension_schema text;
  v_secret bytea;
  v_fingerprint bytea;
BEGIN
  SELECT namespace.nspname INTO v_extension_schema
  FROM pg_catalog.pg_extension AS extension
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = extension.extnamespace
  WHERE extension.extname = 'pgcrypto';
  IF v_extension_schema IS NULL THEN
    RAISE EXCEPTION 'pgcrypto is required for private anonymous-origin fingerprints';
  END IF;

  SELECT secret.hmac_key INTO v_secret
  FROM quiz_private.quiz_rate_limit_secret AS secret
  WHERE secret.singleton;
  IF v_secret IS NULL THEN
    RAISE EXCEPTION 'anonymous practice rate-limit secret is unavailable';
  END IF;

  EXECUTE pg_catalog.format('SELECT %I.hmac($1, $2, $3)', v_extension_schema)
    INTO v_fingerprint
    USING pg_catalog.convert_to(p_origin, 'UTF8'), v_secret, 'sha256';
  RETURN v_fingerprint;
END;
$function$;
ALTER FUNCTION quiz_private.quiz_fingerprint_practice_origin(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION quiz_private.quiz_fingerprint_practice_origin(text)
  FROM PUBLIC, anon, authenticated;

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
  v_headers jsonb;
  v_origin_text text;
  v_origin inet;
  v_fingerprint bytea;
  v_request_count integer;
  v_now timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF v_user_id IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('quiz:practice:' || v_user_id::text, 0)
    );
    SELECT count(*) INTO v_active_count
    FROM quiz_private.quiz_practice_sessions AS session
    WHERE session.user_id = v_user_id
      AND session.completed_at IS NULL
      AND session.expires_at > pg_catalog.now();
    IF v_active_count >= 2 THEN
      RAISE EXCEPTION 'maximum active practice sessions reached' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    -- PostgREST supplies this header from the platform edge. Do not fall back
    -- to headers a browser can choose, nor to a client argument.
    BEGIN
      v_headers := current_setting('request.headers', true)::jsonb;
      v_origin_text := v_headers ->> 'cf-connecting-ip';
      IF v_origin_text IS NULL OR v_origin_text = ''
         OR v_origin_text <> pg_catalog.btrim(v_origin_text)
         OR pg_catalog.strpos(v_origin_text, ',') > 0
         OR pg_catalog.strpos(v_origin_text, '/') > 0
         OR pg_catalog.length(v_origin_text) > 64 THEN
        RAISE EXCEPTION 'trusted origin unavailable';
      END IF;
      v_origin := v_origin_text::inet;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'anonymous practice origin could not be verified'
        USING ERRCODE = 'PT400';
    END;

    v_fingerprint := quiz_private.quiz_fingerprint_practice_origin(
      pg_catalog.host(v_origin)
    );
    INSERT INTO quiz_private.quiz_anon_practice_rate_limits AS rate_limit
      (origin_fingerprint, window_started_at, request_count, last_seen_at)
    VALUES (v_fingerprint, v_now, 1, v_now)
    ON CONFLICT (origin_fingerprint) DO UPDATE
    SET window_started_at = CASE
          WHEN rate_limit.window_started_at <= v_now - interval '15 minutes' THEN v_now
          ELSE rate_limit.window_started_at
        END,
        request_count = CASE
          WHEN rate_limit.window_started_at <= v_now - interval '15 minutes' THEN 1
          ELSE rate_limit.request_count + 1
        END,
        last_seen_at = v_now
    WHERE rate_limit.window_started_at <= v_now - interval '15 minutes'
       OR rate_limit.request_count < 10
    RETURNING request_count INTO v_request_count;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'anonymous practice rate limit exceeded'
        USING ERRCODE = 'PT429';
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
  VALUES (v_session_id, v_session_token, v_user_id, v_question_ids, v_correct_indices);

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

-- The scheduled wrapper can execute with the non-login maintenance identity.
-- Only old, uncompleted rows without results and old quota fingerprints are
-- visible/deletable to this role; result rows are readable only for the
-- existence check used to protect history.
DO $role_preflight$
DECLARE
  v_role record;
BEGIN
  SELECT rolcanlogin, rolinherit, rolsuper, rolcreatedb,
         rolcreaterole, rolreplication, rolbypassrls
    INTO v_role
  FROM pg_catalog.pg_roles
  WHERE rolname = 'quiz_maintenance';

  IF NOT FOUND THEN
    EXECUTE 'CREATE ROLE quiz_maintenance NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
  ELSIF v_role.rolcanlogin
     OR v_role.rolinherit
     OR v_role.rolsuper
     OR v_role.rolcreatedb
     OR v_role.rolcreaterole
     OR v_role.rolreplication
     OR v_role.rolbypassrls
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.pg_auth_members m
       JOIN pg_catalog.pg_roles r ON r.oid = m.roleid
       JOIN pg_catalog.pg_roles member ON member.oid = m.member
       WHERE r.rolname = 'quiz_maintenance'
          OR member.rolname = 'quiz_maintenance'
     )
  THEN
    RAISE EXCEPTION 'existing quiz_maintenance role has unexpected attributes or memberships; manual review required';
  END IF;
END;
$role_preflight$;
GRANT USAGE ON SCHEMA public, quiz_private TO quiz_maintenance;
GRANT SELECT, UPDATE, DELETE ON quiz_private.quiz_practice_sessions,
  quiz_private.quiz_sessions, quiz_private.quiz_anon_practice_rate_limits
  TO quiz_maintenance;
GRANT SELECT ON public.quiz_match_results TO quiz_maintenance;
CREATE POLICY quiz_maintenance_expired_practice_select
  ON quiz_private.quiz_practice_sessions FOR SELECT TO quiz_maintenance
  USING (expires_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_expired_practice_delete
  ON quiz_private.quiz_practice_sessions FOR DELETE TO quiz_maintenance
  USING (expires_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_expired_practice_lock
  ON quiz_private.quiz_practice_sessions FOR UPDATE TO quiz_maintenance
  USING (expires_at < pg_catalog.now() - interval '24 hours')
  WITH CHECK (expires_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_expired_ranked_select
  ON quiz_private.quiz_sessions FOR SELECT TO quiz_maintenance
  USING (completed_at IS NULL AND expires_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_expired_ranked_delete
  ON quiz_private.quiz_sessions FOR DELETE TO quiz_maintenance
  USING (completed_at IS NULL AND expires_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_expired_ranked_lock
  ON quiz_private.quiz_sessions FOR UPDATE TO quiz_maintenance
  USING (completed_at IS NULL AND expires_at < pg_catalog.now() - interval '24 hours')
  WITH CHECK (completed_at IS NULL AND expires_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_result_lookup
  ON public.quiz_match_results FOR SELECT TO quiz_maintenance
  USING (EXISTS (
    SELECT 1 FROM quiz_private.quiz_sessions AS session
    WHERE session.session_id = quiz_match_results.session_id
      AND session.completed_at IS NULL
      AND session.expires_at < pg_catalog.now() - interval '24 hours'
  ));
CREATE POLICY quiz_maintenance_rate_retention_select
  ON quiz_private.quiz_anon_practice_rate_limits FOR SELECT TO quiz_maintenance
  USING (last_seen_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_rate_retention_delete
  ON quiz_private.quiz_anon_practice_rate_limits FOR DELETE TO quiz_maintenance
  USING (last_seen_at < pg_catalog.now() - interval '24 hours');
CREATE POLICY quiz_maintenance_rate_retention_lock
  ON quiz_private.quiz_anon_practice_rate_limits FOR UPDATE TO quiz_maintenance
  USING (last_seen_at < pg_catalog.now() - interval '24 hours')
  WITH CHECK (last_seen_at < pg_catalog.now() - interval '24 hours');

CREATE OR REPLACE FUNCTION public.quiz_cleanup_expired_sessions(p_batch_size integer DEFAULT 500)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_practice_deleted integer := 0;
  v_ranked_deleted integer := 0;
  v_rate_buckets_deleted integer := 0;
BEGIN
  IF p_batch_size < 1 OR p_batch_size > 1000 THEN
    RAISE EXCEPTION 'batch size must be between 1 and 1000';
  END IF;

  WITH stale AS (
    SELECT session_id FROM quiz_private.quiz_practice_sessions
    WHERE expires_at < pg_catalog.now() - interval '24 hours'
    ORDER BY expires_at FOR UPDATE SKIP LOCKED LIMIT p_batch_size
  )
  DELETE FROM quiz_private.quiz_practice_sessions AS session
  USING stale WHERE session.session_id = stale.session_id;
  GET DIAGNOSTICS v_practice_deleted = ROW_COUNT;

  WITH stale AS (
    SELECT session.session_id FROM quiz_private.quiz_sessions AS session
    WHERE session.completed_at IS NULL
      AND session.expires_at < pg_catalog.now() - interval '24 hours'
      AND NOT EXISTS (
        SELECT 1 FROM public.quiz_match_results AS result
        WHERE result.session_id = session.session_id
      )
    ORDER BY session.expires_at FOR UPDATE SKIP LOCKED LIMIT p_batch_size
  )
  DELETE FROM quiz_private.quiz_sessions AS session
  USING stale WHERE session.session_id = stale.session_id;
  GET DIAGNOSTICS v_ranked_deleted = ROW_COUNT;

  WITH stale AS (
    SELECT origin_fingerprint FROM quiz_private.quiz_anon_practice_rate_limits
    WHERE last_seen_at < pg_catalog.now() - interval '24 hours'
    ORDER BY last_seen_at FOR UPDATE SKIP LOCKED LIMIT p_batch_size
  )
  DELETE FROM quiz_private.quiz_anon_practice_rate_limits AS rate_limit
  USING stale WHERE rate_limit.origin_fingerprint = stale.origin_fingerprint;
  GET DIAGNOSTICS v_rate_buckets_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'practice_deleted', v_practice_deleted,
    'ranked_deleted', v_ranked_deleted,
    'anonymous_rate_buckets_deleted', v_rate_buckets_deleted
  );
END;
$function$;

GRANT CREATE ON SCHEMA public TO quiz_maintenance;
ALTER FUNCTION public.quiz_cleanup_expired_sessions(integer) OWNER TO quiz_maintenance;
REVOKE CREATE ON SCHEMA public FROM quiz_maintenance;
REVOKE ALL ON FUNCTION public.quiz_cleanup_expired_sessions(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_cleanup_expired_sessions(integer) TO postgres;

COMMENT ON TABLE quiz_private.quiz_anon_practice_rate_limits IS
  'Keyed HMAC fingerprints for anonymous practice quotas; retention is 24h after last use.';
COMMENT ON FUNCTION public.quiz_begin_practice_game() IS
  'Starts practice; anonymous calls are quota-limited by the platform-provided cf-connecting-ip header.';
