-- Contract tests for the two quiz migrations.
-- Run only against a disposable local PostgreSQL/Supabase database after both
-- migrations have been applied. This file checks effective ACLs and catalog
-- structure; it does not replace role-switched behavioral tests with synthetic
-- auth.users identities.
BEGIN;

SELECT plan(32);

SELECT has_table('public', 'quiz_questions', 'question table exists');
SELECT ok(NOT has_column_privilege('anon', 'public.quiz_questions', 'correct_index', 'SELECT'),
  'anon cannot SELECT correct_index');
SELECT ok(NOT has_column_privilege('authenticated', 'public.quiz_questions', 'correct_index', 'SELECT'),
  'authenticated cannot SELECT correct_index');
SELECT ok(has_column_privilege('anon', 'public.quiz_questions', 'question', 'SELECT'),
  'anon can SELECT public question text');
SELECT ok(has_column_privilege('authenticated', 'public.quiz_questions', 'options', 'SELECT'),
  'authenticated can SELECT public options');
SELECT ok(NOT has_table_privilege('anon', 'public.quiz_questions', 'SELECT'),
  'anon has no table-wide SELECT on questions');
SELECT ok(NOT has_table_privilege('authenticated', 'public.quiz_questions', 'SELECT'),
  'authenticated has no table-wide SELECT on questions');
SELECT ok(has_table_privilege('authenticated', 'public.quiz_question_history', 'SELECT'),
  'authenticated can reach history only subject to RLS');
SELECT ok(NOT has_table_privilege('anon', 'public.quiz_question_history', 'SELECT'),
  'anon cannot SELECT history');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.quiz_questions'::regclass),
  'question RLS is enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.quiz_question_history'::regclass),
  'history RLS is enabled');
SELECT ok(EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='quiz_questions'
  AND policyname='quiz_questions_public_read_published' AND cmd='SELECT'),
  'published-question read policy exists');
SELECT ok(EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='quiz_question_history'
  AND policyname='quiz_question_history_admin_read' AND cmd='SELECT'),
  'admin history policy exists');

SELECT ok(NOT has_function_privilege('anon', 'public.quiz_admin_get_question(uuid)', 'EXECUTE'),
  'anon cannot execute admin get-question RPC');
SELECT ok(has_function_privilege('authenticated', 'public.quiz_admin_get_question(uuid)', 'EXECUTE'),
  'authenticated may call admin RPC, with authorization enforced inside it');
SELECT ok(NOT has_function_privilege('anon', 'public.quiz_admin_list_questions(text,text,text)', 'EXECUTE'),
  'anon cannot execute admin list RPC');
SELECT ok(has_function_privilege('authenticated', 'public.quiz_admin_create_question(text,jsonb,smallint,text,text,text,text,text)', 'EXECUTE'),
  'authenticated may call admin create RPC, with authorization enforced inside it');

SELECT ok(NOT has_schema_privilege('anon', 'quiz_private', 'USAGE'),
  'anon has no usage on quiz_private');
SELECT ok(NOT has_schema_privilege('authenticated', 'quiz_private', 'USAGE'),
  'authenticated has no usage on quiz_private');
SELECT ok(NOT has_table_privilege('anon', 'quiz_private.quiz_sessions', 'SELECT'),
  'anon cannot SELECT private sessions');
SELECT ok(NOT has_table_privilege('authenticated', 'quiz_private.quiz_sessions', 'SELECT'),
  'authenticated cannot SELECT private sessions');
SELECT ok(NOT has_table_privilege('anon', 'public.quiz_players', 'SELECT'),
  'anon cannot SELECT player identities directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.quiz_players', 'SELECT'),
  'authenticated cannot SELECT player identities directly');
SELECT ok(NOT has_table_privilege('anon', 'public.quiz_match_results', 'SELECT'),
  'anon cannot SELECT match results directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.quiz_match_results', 'SELECT'),
  'authenticated cannot SELECT match results directly');

SELECT ok(NOT has_function_privilege('anon', 'public.quiz_begin_ranked_game()', 'EXECUTE'),
  'anon cannot begin a ranked game');
SELECT ok(has_function_privilege('authenticated', 'public.quiz_begin_ranked_game()', 'EXECUTE'),
  'authenticated can begin a ranked game');
SELECT ok(NOT has_function_privilege('anon', 'public.quiz_submit_ranked_answer(uuid,integer,smallint)', 'EXECUTE'),
  'anon cannot submit ranked answers');
SELECT ok(has_function_privilege('authenticated', 'public.quiz_finish_ranked_game(uuid)', 'EXECUTE'),
  'authenticated can finish an owned ranked game');
SELECT ok(has_function_privilege('anon', 'public.quiz_get_leaderboard(text)', 'EXECUTE'),
  'anon can call the limited public leaderboard RPC');
SELECT ok(NOT has_function_privilege('anon', 'public.quiz_get_my_stats()', 'EXECUTE'),
  'anon cannot read individual stats');
SELECT ok(has_function_privilege('authenticated', 'public.quiz_get_my_stats()', 'EXECUTE'),
  'authenticated can call the owner-scoped stats RPC');

SELECT * FROM finish();
ROLLBACK;
