-- Gerenciador do Quiz. Arquivo preparado localmente; não aplicar sem revisão.
-- Esta migration pressupõe execução administrativa no projeto Supabase, idealmente
-- como postgres. A verificação abaixo recusa objetos preexistentes não identificados
-- por este schema; não remove policies nem triggers de terceiros.
-- DDL (esta migration) e carga de dados (supabase/seed/quiz_questions_legacy.sql)
-- são operações separadas. A carga administrativa como postgres não tem auth.uid(),
-- então actor_id/created_by ficam NULL, mas o trigger grava o histórico. Operações
-- do cliente autenticado passam pelas grants/RLS e registram auth.uid() como autor.
DO $quiz_preflight$
DECLARE
  relation_name text;
  relation_oid oid;
  column_check record;
  expected_columns text[];
  expected_constraints text[];
  actual_type text;
  actual_not_null boolean;
  actual_default text;
  identity_kind text;
  actual_constraint text;
  constraint_check record;
  object_oid oid;
  object_comment text;
BEGIN
  FOR relation_name IN SELECT unnest(ARRAY['public.quiz_questions', 'public.quiz_question_history']) LOOP
    relation_oid := to_regclass(relation_name);
    IF relation_oid IS NULL THEN CONTINUE; END IF;

    IF relation_name = 'public.quiz_questions' THEN
      expected_columns := ARRAY['id','legacy_id','question','options','correct_index','explanation','reference','category','difficulty','status','created_at','updated_at','published_at','created_by','updated_by'];
      expected_constraints := ARRAY['quiz_questions_pkey','quiz_questions_legacy_id_unique','quiz_questions_question_valid','quiz_questions_options_valid','quiz_questions_correct_index_valid','quiz_questions_explanation_valid','quiz_questions_reference_valid','quiz_questions_category_valid','quiz_questions_difficulty_valid','quiz_questions_status_valid','quiz_questions_created_by_fkey','quiz_questions_updated_by_fkey'];
    ELSE
      expected_columns := ARRAY['id','question_id','operation','before_data','after_data','actor_id','changed_at'];
      expected_constraints := ARRAY['quiz_question_history_pkey','quiz_question_history_question_id_fkey','quiz_question_history_actor_id_fkey','quiz_question_history_operation_valid'];
    END IF;

    object_comment := obj_description(relation_oid, 'pg_class');
    IF object_comment IS DISTINCT FROM 'biblia-quiz-schema-v1:' || relation_name THEN
      RAISE EXCEPTION 'Tabela preexistente % sem marcador de compatibilidade esperado; interrompendo para revisão manual.', relation_name;
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_attribute a
      WHERE a.attrelid = relation_oid AND a.attnum > 0 AND NOT a.attisdropped
        AND NOT (a.attname = ANY(expected_columns))
    ) THEN
      RAISE EXCEPTION 'Tabela % possui colunas adicionais; revisão manual necessária.', relation_name;
    END IF;

    IF relation_name = 'public.quiz_questions' THEN
      FOR column_check IN SELECT * FROM (VALUES
        ('id','uuid',true),('legacy_id','text',false),('question','text',true),('options','jsonb',true),
        ('correct_index','smallint',true),('explanation','text',false),('reference','text',false),
        ('category','text',true),('difficulty','text',true),('status','text',true),
        ('created_at','timestamp with time zone',true),('updated_at','timestamp with time zone',true),
        ('published_at','timestamp with time zone',false),('created_by','uuid',false),('updated_by','uuid',false)
      ) AS expected(column_name, data_type, not_null) LOOP
        SELECT format_type(a.atttypid, a.atttypmod), a.attnotnull INTO actual_type, actual_not_null
        FROM pg_attribute a WHERE a.attrelid = relation_oid AND a.attname = column_check.column_name AND a.attnum > 0 AND NOT a.attisdropped;
        IF NOT FOUND OR actual_type IS DISTINCT FROM column_check.data_type OR actual_not_null IS DISTINCT FROM column_check.not_null THEN
          RAISE EXCEPTION 'Tabela % incompatível: coluna % ausente ou com tipo/nullability inesperados.', relation_name, column_check.column_name;
        END IF;
      END LOOP;
      SELECT pg_get_expr(d.adbin, d.adrelid) INTO actual_default
      FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
      WHERE d.adrelid = relation_oid AND a.attname = 'id';
      IF actual_default IS NULL OR actual_default !~* 'gen_random_uuid' THEN
        RAISE EXCEPTION 'Tabela % tem default incompatível para id.', relation_name;
      END IF;
    ELSE
      FOR column_check IN SELECT * FROM (VALUES
        ('id','bigint',true),('question_id','uuid',true),('operation','text',true),
        ('before_data','jsonb',false),('after_data','jsonb',true),('actor_id','uuid',false),
        ('changed_at','timestamp with time zone',true)
      ) AS expected(column_name, data_type, not_null) LOOP
        SELECT format_type(a.atttypid, a.atttypmod), a.attnotnull INTO actual_type, actual_not_null
        FROM pg_attribute a WHERE a.attrelid = relation_oid AND a.attname = column_check.column_name AND a.attnum > 0 AND NOT a.attisdropped;
        IF NOT FOUND OR actual_type IS DISTINCT FROM column_check.data_type OR actual_not_null IS DISTINCT FROM column_check.not_null THEN
          RAISE EXCEPTION 'Tabela % incompatível: coluna % ausente ou com tipo/nullability inesperados.', relation_name, column_check.column_name;
        END IF;
      END LOOP;
      SELECT a.attidentity INTO identity_kind
      FROM pg_attribute a WHERE a.attrelid = relation_oid AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;
      IF identity_kind IS DISTINCT FROM 'a' THEN
        RAISE EXCEPTION 'Tabela % precisa manter id GENERATED ALWAYS AS IDENTITY.', relation_name;
      END IF;
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_constraint c
      WHERE c.conrelid = relation_oid AND NOT (c.conname = ANY(expected_constraints))
    ) OR EXISTS (
      SELECT 1 FROM unnest(expected_constraints) expected(name)
      WHERE NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid = relation_oid AND c.conname = expected.name AND c.convalidated)
    ) THEN
      RAISE EXCEPTION 'Tabela % possui constraints ausentes/desconhecidas ou não validadas; revisão manual necessária.', relation_name;
    END IF;

    IF relation_name = 'public.quiz_questions' THEN
      FOR constraint_check IN SELECT * FROM (VALUES
        ('quiz_questions_pkey','PRIMARY KEY [(]id[)]'),
        ('quiz_questions_legacy_id_unique','UNIQUE [(]legacy_id[)]'),
        ('quiz_questions_question_valid','question.*btrim.*1000'),
        ('quiz_questions_options_valid','quiz_options_valid[(]options[)]'),
        ('quiz_questions_correct_index_valid','correct_index.*0.*correct_index.*3'),
        ('quiz_questions_explanation_valid','explanation.*4000'),
        ('quiz_questions_reference_valid','reference.*200'),
        ('quiz_questions_category_valid','category.*btrim.*100'),
        ('quiz_questions_difficulty_valid','difficulty.*easy.*medium.*hard'),
        ('quiz_questions_status_valid','status.*draft.*published.*inactive'),
        ('quiz_questions_created_by_fkey','FOREIGN KEY [(]created_by[)].*auth.users[(]id[)].*SET NULL'),
        ('quiz_questions_updated_by_fkey','FOREIGN KEY [(]updated_by[)].*auth.users[(]id[)].*SET NULL')
      ) AS expected(constraint_name, definition_pattern) LOOP
        SELECT pg_get_constraintdef(c.oid) INTO actual_constraint
        FROM pg_constraint c WHERE c.conrelid = relation_oid AND c.conname = constraint_check.constraint_name AND c.convalidated;
        IF NOT FOUND OR actual_constraint !~* constraint_check.definition_pattern THEN
          RAISE EXCEPTION 'Constraint % de % não corresponde ao contrato esperado.', constraint_check.constraint_name, relation_name;
        END IF;
      END LOOP;
    ELSE
      FOR constraint_check IN SELECT * FROM (VALUES
        ('quiz_question_history_pkey','PRIMARY KEY [(]id[)]'),
        ('quiz_question_history_question_id_fkey','FOREIGN KEY [(]question_id[)].*quiz_questions[(]id[)].*RESTRICT'),
        ('quiz_question_history_actor_id_fkey','FOREIGN KEY [(]actor_id[)].*auth.users[(]id[)].*SET NULL'),
        ('quiz_question_history_operation_valid','operation.*insert.*update')
      ) AS expected(constraint_name, definition_pattern) LOOP
        SELECT pg_get_constraintdef(c.oid) INTO actual_constraint
        FROM pg_constraint c WHERE c.conrelid = relation_oid AND c.conname = constraint_check.constraint_name AND c.convalidated;
        IF NOT FOUND OR actual_constraint !~* constraint_check.definition_pattern THEN
          RAISE EXCEPTION 'Constraint % de % não corresponde ao contrato esperado.', constraint_check.constraint_name, relation_name;
        END IF;
      END LOOP;
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = split_part(relation_name, '.', 2)
        AND CASE p.tablename
          WHEN 'quiz_questions' THEN p.policyname NOT IN ('quiz_questions_public_read_published','quiz_questions_admin_read','quiz_questions_admin_insert','quiz_questions_admin_update','quiz_questions_admin_delete')
          ELSE p.policyname NOT IN ('quiz_question_history_admin_read','quiz_question_history_no_client_write')
        END
    ) THEN
      RAISE EXCEPTION 'Tabela % possui RLS policies não gerenciadas por esta migration; revisão manual necessária.', relation_name;
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_trigger t
      WHERE t.tgrelid = relation_oid AND NOT t.tgisinternal
        AND CASE relation_name
          WHEN 'public.quiz_questions' THEN t.tgname NOT IN ('quiz_questions_stamp','quiz_questions_audit')
          ELSE true
        END
    ) THEN
      RAISE EXCEPTION 'Tabela % possui triggers não gerenciados por esta migration; revisão manual necessária.', relation_name;
    END IF;
  END LOOP;

  FOREACH relation_name IN ARRAY ARRAY[
    'public.quiz_options_valid(jsonb)','public.is_quiz_admin()','public.quiz_questions_stamp()','public.quiz_questions_audit()',
    'public.quiz_admin_list_questions(text,text,text)',
    'public.quiz_admin_get_question(uuid)',
    'public.quiz_admin_create_question(text,jsonb,smallint,text,text,text,text,text)',
    'public.quiz_admin_update_question(uuid,text,jsonb,smallint,text,text,text,text,text)',
    'public.quiz_admin_set_question_status(uuid,text)'
  ] LOOP
    object_oid := to_regprocedure(relation_name);
    IF object_oid IS NOT NULL THEN
      object_comment := obj_description(object_oid, 'pg_proc');
      IF object_comment IS DISTINCT FROM 'biblia-quiz-function-v1:' || relation_name THEN
        RAISE EXCEPTION 'Função preexistente % sem marcador de compatibilidade; revisão manual necessária.', relation_name;
      END IF;
    END IF;
  END LOOP;
END;
$quiz_preflight$;

CREATE OR REPLACE FUNCTION public.quiz_options_valid(value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN jsonb_typeof(value) IS DISTINCT FROM 'array' THEN false
    WHEN jsonb_array_length(value) <> 4 THEN false
    ELSE NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(value) AS option_item(value)
      WHERE jsonb_typeof(option_item.value) <> 'string'
         OR length(btrim(option_item.value #>> '{}')) = 0
         OR length(option_item.value #>> '{}') > 500
    )
  END;
$$;
COMMENT ON FUNCTION public.quiz_options_valid(jsonb) IS 'biblia-quiz-function-v1:public.quiz_options_valid(jsonb)';
REVOKE ALL ON FUNCTION public.quiz_options_valid(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_options_valid(jsonb) TO authenticated;

-- A função obtém a identidade do JWT validado pelo Postgres; o cliente não fornece e-mail.
CREATE OR REPLACE FUNCTION public.is_quiz_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users AS app_user
    WHERE app_user.id = (SELECT auth.uid())
      AND app_user.email_confirmed_at IS NOT NULL
      AND lower(app_user.email) IN ('lusilvafs@gmail.com', 'lu_silvafsa@hotmail.com')
  );
$$;
ALTER FUNCTION public.is_quiz_admin() OWNER TO postgres;
COMMENT ON FUNCTION public.is_quiz_admin() IS 'biblia-quiz-function-v1:public.is_quiz_admin()';
REVOKE ALL ON FUNCTION public.is_quiz_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_quiz_admin() TO authenticated;

CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id uuid CONSTRAINT quiz_questions_pkey PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_id text CONSTRAINT quiz_questions_legacy_id_unique UNIQUE,
  question text NOT NULL CONSTRAINT quiz_questions_question_valid CHECK (length(btrim(question)) BETWEEN 1 AND 1000),
  options jsonb NOT NULL CONSTRAINT quiz_questions_options_valid CHECK (public.quiz_options_valid(options)),
  correct_index smallint NOT NULL CONSTRAINT quiz_questions_correct_index_valid CHECK (correct_index BETWEEN 0 AND 3),
  explanation text CONSTRAINT quiz_questions_explanation_valid CHECK (explanation IS NULL OR length(explanation) <= 4000),
  reference text CONSTRAINT quiz_questions_reference_valid CHECK (reference IS NULL OR length(reference) <= 200),
  category text NOT NULL DEFAULT 'Geral' CONSTRAINT quiz_questions_category_valid CHECK (length(btrim(category)) BETWEEN 1 AND 100),
  difficulty text NOT NULL DEFAULT 'medium' CONSTRAINT quiz_questions_difficulty_valid CHECK (difficulty IN ('easy', 'medium', 'hard')),
  status text NOT NULL DEFAULT 'draft' CONSTRAINT quiz_questions_status_valid CHECK (status IN ('draft', 'published', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  created_by uuid CONSTRAINT quiz_questions_created_by_fkey REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid CONSTRAINT quiz_questions_updated_by_fkey REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.quiz_question_history (
  id bigint GENERATED ALWAYS AS IDENTITY CONSTRAINT quiz_question_history_pkey PRIMARY KEY,
  question_id uuid NOT NULL CONSTRAINT quiz_question_history_question_id_fkey REFERENCES public.quiz_questions(id) ON DELETE RESTRICT,
  operation text NOT NULL CONSTRAINT quiz_question_history_operation_valid CHECK (operation IN ('insert', 'update')),
  before_data jsonb,
  after_data jsonb NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quiz_questions_published_updated_idx
  ON public.quiz_questions (updated_at DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS quiz_questions_category_status_idx
  ON public.quiz_questions (category, status);
CREATE INDEX IF NOT EXISTS quiz_questions_status_updated_idx
  ON public.quiz_questions (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS quiz_question_history_question_changed_idx
  ON public.quiz_question_history (question_id, changed_at DESC);

CREATE OR REPLACE FUNCTION public.quiz_questions_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  actor uuid := (SELECT auth.uid());
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    NEW.updated_at := now();
    NEW.created_by := actor;
    NEW.updated_by := actor;
    IF NEW.status = 'published' THEN NEW.published_at := now();
    ELSE NEW.published_at := NULL; END IF;
    RETURN NEW;
  END IF;

  NEW.id := OLD.id;
  NEW.legacy_id := OLD.legacy_id;
  NEW.created_at := OLD.created_at;
  NEW.created_by := OLD.created_by;
  NEW.updated_at := now();
  NEW.updated_by := actor;
  IF NEW.status = 'published' AND OLD.status <> 'published' THEN
    NEW.published_at := now();
  ELSIF NEW.status <> 'published' THEN
    NEW.published_at := NULL;
  ELSE
    NEW.published_at := OLD.published_at;
  END IF;
  RETURN NEW;
END;
$$;
COMMENT ON FUNCTION public.quiz_questions_stamp() IS 'biblia-quiz-function-v1:public.quiz_questions_stamp()';

CREATE OR REPLACE FUNCTION public.quiz_questions_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := (SELECT auth.uid());
  old_data jsonb;
  new_data jsonb;
BEGIN
  -- Uma importação executada por postgres não tem auth.uid(); actor_id fica NULL,
  -- mas o trigger continua registrando o snapshot depois da gravação da pergunta.
  IF TG_OP = 'INSERT' THEN
    new_data := to_jsonb(NEW) - 'created_by' - 'updated_by';
    INSERT INTO public.quiz_question_history (question_id, operation, after_data, actor_id)
      VALUES (NEW.id, 'insert', new_data, actor);
    RETURN NEW;
  END IF;
  old_data := to_jsonb(OLD) - 'created_by' - 'updated_by';
  new_data := to_jsonb(NEW) - 'created_by' - 'updated_by';
  INSERT INTO public.quiz_question_history (question_id, operation, before_data, after_data, actor_id)
    VALUES (NEW.id, 'update', old_data, new_data, actor);
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.quiz_questions_audit() OWNER TO postgres;
COMMENT ON FUNCTION public.quiz_questions_audit() IS 'biblia-quiz-function-v1:public.quiz_questions_audit()';
REVOKE ALL ON FUNCTION public.quiz_questions_stamp() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_questions_stamp() TO authenticated;
REVOKE ALL ON FUNCTION public.quiz_questions_audit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_questions_audit() TO authenticated;
DROP TRIGGER IF EXISTS quiz_questions_stamp ON public.quiz_questions;
CREATE TRIGGER quiz_questions_stamp
BEFORE INSERT OR UPDATE ON public.quiz_questions
FOR EACH ROW EXECUTE FUNCTION public.quiz_questions_stamp();
DROP TRIGGER IF EXISTS quiz_questions_audit ON public.quiz_questions;
CREATE TRIGGER quiz_questions_audit
AFTER INSERT OR UPDATE ON public.quiz_questions
FOR EACH ROW EXECUTE FUNCTION public.quiz_questions_audit();

ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_question_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS quiz_questions_public_read_published ON public.quiz_questions;
CREATE POLICY quiz_questions_public_read_published
  ON public.quiz_questions FOR SELECT TO anon, authenticated
  USING (status = 'published');
-- O acesso administrativo de leitura usa RPCs de saída limitada, não a tabela.
DROP POLICY IF EXISTS quiz_questions_admin_read ON public.quiz_questions;
DROP POLICY IF EXISTS quiz_questions_admin_insert ON public.quiz_questions;
CREATE POLICY quiz_questions_admin_insert
  ON public.quiz_questions FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_quiz_admin()) AND status IN ('draft', 'published'));
DROP POLICY IF EXISTS quiz_questions_admin_update ON public.quiz_questions;
CREATE POLICY quiz_questions_admin_update
  ON public.quiz_questions FOR UPDATE TO authenticated
  USING ((SELECT public.is_quiz_admin()))
  WITH CHECK ((SELECT public.is_quiz_admin()));
DROP POLICY IF EXISTS quiz_questions_admin_delete ON public.quiz_questions;
CREATE POLICY quiz_questions_admin_delete
  ON public.quiz_questions FOR DELETE TO authenticated
  USING (false);

DROP POLICY IF EXISTS quiz_question_history_admin_read ON public.quiz_question_history;
CREATE POLICY quiz_question_history_admin_read
  ON public.quiz_question_history FOR SELECT TO authenticated
  USING ((SELECT public.is_quiz_admin()));
DROP POLICY IF EXISTS quiz_question_history_no_client_write ON public.quiz_question_history;
CREATE POLICY quiz_question_history_no_client_write
  ON public.quiz_question_history FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

REVOKE ALL ON public.quiz_questions, public.quiz_question_history FROM anon, authenticated;
REVOKE ALL ON public.quiz_questions, public.quiz_question_history FROM PUBLIC;
GRANT SELECT (id, question, options, category, difficulty, reference)
  ON public.quiz_questions TO anon, authenticated;
GRANT SELECT ON public.quiz_question_history TO authenticated;

COMMENT ON TABLE public.quiz_questions IS 'biblia-quiz-schema-v1:public.quiz_questions';
COMMENT ON TABLE public.quiz_question_history IS 'biblia-quiz-schema-v1:public.quiz_question_history';

-- O gabarito é retornado somente por RPCs autenticadas que validam a allowlist
-- pelo auth.uid() no banco. O cliente não recebe SELECT/INSERT/UPDATE em correct_index.
CREATE OR REPLACE FUNCTION public.quiz_admin_list_questions(
  p_search text, p_category text, p_status text
)
RETURNS TABLE (
  id uuid, legacy_id text, question text, options jsonb, explanation text,
  reference text, category text, difficulty text, status text,
  created_at timestamptz, updated_at timestamptz, published_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.is_quiz_admin() THEN
    RAISE EXCEPTION 'quiz administration is not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT q.id, q.legacy_id, q.question, q.options, q.explanation, q.reference,
         q.category, q.difficulty, q.status, q.created_at, q.updated_at, q.published_at
  FROM public.quiz_questions AS q
  WHERE (nullif(btrim(p_search), '') IS NULL OR q.question ILIKE '%' || btrim(p_search) || '%')
    AND (p_category IS NULL OR q.category = p_category)
    AND (p_status IS NULL OR q.status = p_status)
  ORDER BY q.updated_at DESC;
END;
$function$;
ALTER FUNCTION public.quiz_admin_list_questions(text,text,text) OWNER TO postgres;
COMMENT ON FUNCTION public.quiz_admin_list_questions(text,text,text) IS 'biblia-quiz-function-v1:public.quiz_admin_list_questions(text,text,text)';
REVOKE ALL ON FUNCTION public.quiz_admin_list_questions(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_admin_list_questions(text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_admin_get_question(p_question_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_quiz_admin() THEN
    RAISE EXCEPTION 'quiz administration is not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT to_jsonb(q) - 'created_by' - 'updated_by' INTO v_result
  FROM public.quiz_questions AS q WHERE q.id = p_question_id;
  RETURN v_result;
END;
$function$;
ALTER FUNCTION public.quiz_admin_get_question(uuid) OWNER TO postgres;
COMMENT ON FUNCTION public.quiz_admin_get_question(uuid) IS 'biblia-quiz-function-v1:public.quiz_admin_get_question(uuid)';
REVOKE ALL ON FUNCTION public.quiz_admin_get_question(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_admin_get_question(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_admin_create_question(
  p_question text, p_options jsonb, p_correct_index smallint, p_explanation text,
  p_reference text, p_category text, p_difficulty text, p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_quiz_admin() THEN
    RAISE EXCEPTION 'quiz administration is not authorized' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.quiz_questions AS q
    (question, options, correct_index, explanation, reference, category, difficulty, status)
  VALUES
    (p_question, p_options, p_correct_index, p_explanation, p_reference, p_category, p_difficulty, p_status)
  RETURNING to_jsonb(q) - 'created_by' - 'updated_by' INTO v_result;
  RETURN v_result;
END;
$function$;
ALTER FUNCTION public.quiz_admin_create_question(text,jsonb,smallint,text,text,text,text,text) OWNER TO postgres;
COMMENT ON FUNCTION public.quiz_admin_create_question(text,jsonb,smallint,text,text,text,text,text) IS 'biblia-quiz-function-v1:public.quiz_admin_create_question(text,jsonb,smallint,text,text,text,text,text)';
REVOKE ALL ON FUNCTION public.quiz_admin_create_question(text,jsonb,smallint,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_admin_create_question(text,jsonb,smallint,text,text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_admin_update_question(
  p_question_id uuid, p_question text, p_options jsonb, p_correct_index smallint,
  p_explanation text, p_reference text, p_category text, p_difficulty text, p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_quiz_admin() THEN
    RAISE EXCEPTION 'quiz administration is not authorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.quiz_questions AS q
  SET question = p_question, options = p_options, correct_index = p_correct_index,
      explanation = p_explanation, reference = p_reference, category = p_category,
      difficulty = p_difficulty, status = coalesce(p_status, q.status)
  WHERE q.id = p_question_id
  RETURNING to_jsonb(q) - 'created_by' - 'updated_by' INTO v_result;
  IF NOT FOUND THEN RAISE EXCEPTION 'quiz question not found' USING ERRCODE = 'P0002'; END IF;
  RETURN v_result;
END;
$function$;
ALTER FUNCTION public.quiz_admin_update_question(uuid,text,jsonb,smallint,text,text,text,text,text) OWNER TO postgres;
COMMENT ON FUNCTION public.quiz_admin_update_question(uuid,text,jsonb,smallint,text,text,text,text,text) IS 'biblia-quiz-function-v1:public.quiz_admin_update_question(uuid,text,jsonb,smallint,text,text,text,text,text)';
REVOKE ALL ON FUNCTION public.quiz_admin_update_question(uuid,text,jsonb,smallint,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_admin_update_question(uuid,text,jsonb,smallint,text,text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_admin_set_question_status(p_question_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_quiz_admin() THEN
    RAISE EXCEPTION 'quiz administration is not authorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.quiz_questions AS q SET status = p_status
  WHERE q.id = p_question_id
  RETURNING to_jsonb(q) - 'created_by' - 'updated_by' INTO v_result;
  IF NOT FOUND THEN RAISE EXCEPTION 'quiz question not found' USING ERRCODE = 'P0002'; END IF;
  RETURN v_result;
END;
$function$;
ALTER FUNCTION public.quiz_admin_set_question_status(uuid,text) OWNER TO postgres;
COMMENT ON FUNCTION public.quiz_admin_set_question_status(uuid,text) IS 'biblia-quiz-function-v1:public.quiz_admin_set_question_status(uuid,text)';
REVOKE ALL ON FUNCTION public.quiz_admin_set_question_status(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_admin_set_question_status(uuid,text) TO authenticated;
