'use strict';

// Real multi-connection PostgreSQL contract test. It uses psql over the local
// Unix socket and commits only run-scoped fixtures, which are removed in finally.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');

const db = 'quiz_security_validation';
const socket = `${process.env.HOME}/quiz-pg-native-20261227/socket`;
const ids = [randomUUID(), randomUUID(), randomUUID()];
const emails = ids.map((id, index) => `quiz-concurrency-${id}@example.invalid`);
const prefix = `quiz-concurrency-${randomUUID()}`;
const practiceSessions = new Set();
const rankedSessions = new Set();
const expiredPractice = randomUUID();
const expiredRanked = randomUUID();
const historicalRanked = randomUUID();
const anonymousOrigin = `198.51.100.${1 + Math.floor(Math.random() * 254)}`;
const anonymousLowVolumeOrigin = `203.0.113.${1 + Math.floor(Math.random() * 254)}`;

function psql(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn('psql', [
      '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-h', socket, '-d', db, '-c', sql,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() }));
  });
}

function sqlUuid(value) {
  assert.match(value, /^[0-9a-f-]{36}$/i);
  return `'${value}'::uuid`;
}

function transactionFor(role, userId, call, holdSeconds = 0, headers = null) {
  const setRole = `SET LOCAL ROLE ${role};`;
  const setClaim = role === 'anon' ? ''
    : `SELECT set_config('request.jwt.claim.sub', ${sqlUuid(userId)}::text, true) IS NOT NULL;`;
  const setHeaders = headers
    ? `SELECT set_config('request.headers', '${JSON.stringify(headers)}', true) IS NOT NULL;`
    : '';
  return `BEGIN; ${setRole} ${setClaim} ${setHeaders} SELECT ${call};`
    + (holdSeconds ? ` SELECT pg_catalog.pg_sleep(${holdSeconds});` : '')
    + ' COMMIT;';
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function concurrent(calls, staggerMs = 100) {
  const pending = [];
  for (let index = 0; index < calls.length; index++) {
    if (index) await delay(staggerMs);
    pending.push(psql(calls[index]));
  }
  return Promise.all(pending);
}

function parseReturnedJson(result) {
  const line = result.stdout.split(/\r?\n/).find((item) => item.startsWith('{'));
  assert.ok(line, `RPC did not return JSON: ${result.stderr}`);
  return JSON.parse(line);
}

function sessionCall(mode, userId, hold = 0.45) {
  const rpc = mode === 'ranked'
    ? 'public.quiz_begin_ranked_game()'
    : 'public.quiz_begin_practice_game()';
  const role = mode === 'anon' ? 'anon' : 'authenticated';
  const identity = role === 'anon' ? ids[0] : userId;
  if (mode === 'anon') {
    return transactionFor(role, identity, rpc, hold, {
      'cf-connecting-ip': anonymousLowVolumeOrigin,
      'x-forwarded-for': '192.0.2.250',
    });
  }
  return transactionFor(role, identity, rpc, hold);
}

function anonymousPracticeCall(headers, hold = 0.45) {
  return transactionFor('anon', ids[2], 'public.quiz_begin_practice_game()', hold, headers);
}

function parseFailedResult(result) {
  assert.notEqual(result.code, 0, 'expected request to be rejected');
  return `${result.stderr}\n${result.stdout}`;
}

async function runAnonymousRateLimitTest() {
  const started = Date.now();
  const results = await concurrent(Array.from({ length: 12 }, (_, index) =>
    anonymousPracticeCall({
      'cf-connecting-ip': anonymousOrigin,
      'x-forwarded-for': `192.0.2.${index + 1}`,
      'x-real-ip': `203.0.113.${index + 1}`,
    })), 35);
  const successes = results.filter((result) => result.code === 0);
  const failures = results.filter((result) => result.code !== 0);
  assert.equal(successes.length, 10,
    `expected exactly 10 anonymous starts, got ${successes.length}: ${failures.map((x) => x.stderr).join(' | ')}`);
  assert.equal(failures.length, 2);
  assert.ok(failures.every((result) => /PT429|429|rate limit exceeded/i.test(parseFailedResult(result))),
    'over-quota calls must be rejected with the rate-limit signal');
  assert.ok(results.every((result) => !/198\.51\.100\./.test(result.stderr)),
    'database errors must not echo the origin IP');
  for (const result of successes) practiceSessions.add(parseReturnedJson(result).session_id);
  const overlapMs = Date.now() - started;
  assert.ok(overlapMs >= 350, 'calls did not overlap long enough to exercise atomic quota updates');

  const noTrustedHeader = await psql(anonymousPracticeCall({
    'x-forwarded-for': anonymousOrigin,
    'x-real-ip': anonymousOrigin,
  }, 0));
  assert.match(parseFailedResult(noTrustedHeader), /PT400|could not be verified/i);
  const malformedTrustedHeader = await psql(anonymousPracticeCall({
    'cf-connecting-ip': 'not-an-ip',
  }, 0));
  assert.match(parseFailedResult(malformedTrustedHeader), /PT400|could not be verified/i);

  const fingerprint = await psql(`SELECT encode(quiz_private.quiz_fingerprint_practice_origin('${anonymousOrigin}'), 'hex');`);
  assert.equal(fingerprint.code, 0, fingerprint.stderr);
  const markStale = await psql(`UPDATE quiz_private.quiz_anon_practice_rate_limits
    SET last_seen_at=now()-interval '25 hours'
    WHERE origin_fingerprint=decode('${fingerprint.stdout}', 'hex');`);
  assert.equal(markStale.code, 0, markStale.stderr);
  return { starts: 12, successes: successes.length, rejected: failures.length, overlapMs };
}

async function runExpectedCap(mode, userId, count, expectedSuccesses) {
  const started = Date.now();
  const results = await concurrent(Array.from({ length: count }, () => sessionCall(mode, userId)));
  const elapsed = Date.now() - started;
  const successes = results.filter((result) => result.code === 0);
  const failures = results.filter((result) => result.code !== 0);
  assert.equal(successes.length, expectedSuccesses,
    `${mode}: expected ${expectedSuccesses} successes, got ${successes.length}; ${failures.map((x) => x.stderr).join(' | ')}`);
  for (const result of successes) {
    const payload = parseReturnedJson(result);
    (mode === 'practice' || mode === 'anon' ? practiceSessions : rankedSessions).add(payload.session_id);
  }
  if (failures.length) {
    assert.ok(failures.every((item) => item.stderr.includes('maximum active')),
      `${mode}: rejected call did not report the active-session cap`);
  }
  assert.ok(elapsed >= 350, `${mode}: calls did not overlap long enough to demonstrate lock contention`);
  return { successes: successes.length, failures: failures.length, elapsed };
}

async function countByIds(table, idsToCount, predicate = '') {
  if (!idsToCount.length) return 0;
  const list = idsToCount.map(sqlUuid).join(',');
  const result = await psql(`SELECT count(*) FROM ${table} WHERE session_id IN (${list}) ${predicate};`);
  assert.equal(result.code, 0, result.stderr);
  return Number(result.stdout);
}

async function main() {
  const setup = await psql(`
    BEGIN;
    INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
      (${sqlUuid(ids[0])}, '${emails[0]}', now()),
      (${sqlUuid(ids[1])}, '${emails[1]}', now()),
      (${sqlUuid(ids[2])}, '${emails[2]}', now());
    INSERT INTO public.quiz_questions
      (legacy_id, question, options, correct_index, explanation, reference, category, difficulty, status)
    SELECT '${prefix}-' || n::text, 'Synthetic concurrency question ' || n::text,
      jsonb_build_array('A','B','C','D'), 0, 'synthetic', 'synthetic', 'synthetic', 'easy', 'published'
    FROM generate_series(1,10) AS n;
    COMMIT;
  `);
  assert.equal(setup.code, 0, setup.stderr);

  try {
    const practiceA = await runExpectedCap('practice', ids[0], 3, 2);
    const practiceAcount = await countByIds('quiz_private.quiz_practice_sessions', [...practiceSessions], `AND user_id=${sqlUuid(ids[0])} AND completed_at IS NULL AND expires_at > now()`);
    assert.equal(practiceAcount, 2);

    const practiceB = await runExpectedCap('practice', ids[1], 2, 2);
    const practiceBcount = await countByIds('quiz_private.quiz_practice_sessions', [...practiceSessions], `AND user_id=${sqlUuid(ids[1])} AND completed_at IS NULL AND expires_at > now()`);
    assert.equal(practiceBcount, 2);

    const anonymous = await runExpectedCap('anon', ids[2], 2, 2);
    const anonymousRows = await countByIds('quiz_private.quiz_practice_sessions', [...practiceSessions], 'AND user_id IS NULL');
    assert.equal(anonymousRows, 2);
    const anonymousRateLimit = await runAnonymousRateLimitTest();

    const rankedA = await runExpectedCap('ranked', ids[0], 2, 1);
    const rankedB = await runExpectedCap('ranked', ids[1], 1, 1);
    assert.equal(await countByIds('quiz_private.quiz_sessions', [...rankedSessions], `AND user_id=${sqlUuid(ids[0])} AND completed_at IS NULL AND expires_at > now()`), 1);
    assert.equal(await countByIds('quiz_private.quiz_sessions', [...rankedSessions], `AND user_id=${sqlUuid(ids[1])} AND completed_at IS NULL AND expires_at > now()`), 1);

    // Complete a third account's game before two independent finish callers race.
    const begin = await psql(transactionFor('authenticated', ids[2], 'public.quiz_begin_ranked_game()'));
    assert.equal(begin.code, 0, begin.stderr);
    const finishSession = parseReturnedJson(begin).session_id;
    rankedSessions.add(finishSession);
    const answer = await psql(`
      BEGIN; SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', ${sqlUuid(ids[2])}::text, true) IS NOT NULL;
      DO $answers$
      BEGIN
        FOR ordinal_no IN 1..10 LOOP
          PERFORM public.quiz_submit_ranked_answer(${sqlUuid(finishSession)}, ordinal_no, 0::smallint);
        END LOOP;
      END;
      $answers$;
      COMMIT;
    `);
    assert.equal(answer.code, 0, answer.stderr);

    const finishSql = transactionFor('authenticated', ids[2],
      `public.quiz_finish_ranked_game(${sqlUuid(finishSession)})`, 0.45);
    const finishResults = await concurrent([finishSql, finishSql], 100);
    assert.ok(finishResults.every((result) => result.code === 0), finishResults.map((x) => x.stderr).join(' | '));
    const finishPayloads = finishResults.map(parseReturnedJson);
    assert.deepEqual(finishPayloads[0], finishPayloads[1]);
    assert.equal(finishPayloads[0].total_questions, 10);
    assert.equal(await countByIds('public.quiz_match_results', [finishSession]), 1);

    const wrongOwner = await psql(transactionFor('authenticated', ids[0],
      `public.quiz_finish_ranked_game(${sqlUuid(finishSession)})`));
    assert.notEqual(wrongOwner.code, 0);
    assert.match(wrongOwner.stderr, /ranked game session not found/);

    const expiredFixture = await psql(`
      INSERT INTO quiz_private.quiz_practice_sessions
        (session_id, session_token, user_id, question_ids, correct_indices, started_at, expires_at, completed_at)
      SELECT ${sqlUuid(expiredPractice)}, gen_random_uuid(), ${sqlUuid(ids[0])},
        array_fill((SELECT id FROM public.quiz_questions WHERE legacy_id LIKE '${prefix}-%' LIMIT 1), ARRAY[10]),
        array_fill(0::smallint, ARRAY[10]), now()-interval '3 days', now()-interval '2 days', now()-interval '2 days';
      INSERT INTO quiz_private.quiz_sessions
        (session_id, user_id, question_ids, correct_indices, started_at, expires_at)
      SELECT ${sqlUuid(expiredRanked)}, ${sqlUuid(ids[0])},
        array_fill((SELECT id FROM public.quiz_questions WHERE legacy_id LIKE '${prefix}-%' LIMIT 1), ARRAY[10]),
        array_fill(0::smallint, ARRAY[10]), now()-interval '3 days', now()-interval '2 days';
      INSERT INTO quiz_private.quiz_sessions
        (session_id, user_id, question_ids, correct_indices, started_at, expires_at, completed_at)
      SELECT ${sqlUuid(historicalRanked)}, ${sqlUuid(ids[2])},
        array_fill((SELECT id FROM public.quiz_questions WHERE legacy_id LIKE '${prefix}-%' LIMIT 1), ARRAY[10]),
        array_fill(0::smallint, ARRAY[10]), now()-interval '3 days', now()-interval '2 days', now()-interval '2 days';
      INSERT INTO public.quiz_match_results(session_id,user_id,points,correct_answers,total_questions,completed_at)
      VALUES (${sqlUuid(historicalRanked)},${sqlUuid(ids[2])},100,10,10,now()-interval '2 days');
    `);
    assert.equal(expiredFixture.code, 0, expiredFixture.stderr);
    const cleanup = await psql('SELECT public.quiz_cleanup_expired_sessions(20);');
    assert.equal(cleanup.code, 0, cleanup.stderr);
    const cleanupResult = JSON.parse(cleanup.stdout);
    assert.ok(cleanupResult.practice_deleted >= 1);
    assert.ok(cleanupResult.ranked_deleted >= 1);
    assert.ok(cleanupResult.anonymous_rate_buckets_deleted >= 1,
      'cleanup should remove stale anonymous quota fingerprints');
    assert.equal(await countByIds('quiz_private.quiz_practice_sessions', [expiredPractice]), 0);
    assert.equal(await countByIds('quiz_private.quiz_sessions', [expiredRanked]), 0);
    assert.equal(await countByIds('public.quiz_match_results', [historicalRanked]), 1,
      'cleanup must retain completed historical results');

    console.log(JSON.stringify({
      practiceAuthenticatedUserA: practiceA,
      practiceAuthenticatedUserBIsolation: practiceB,
      anonymousPracticeTrustedRateLimit: { lowVolume: anonymous, concurrentQuota: anonymousRateLimit },
      rankedUserA: rankedA,
      rankedUserBIsolation: rankedB,
      simultaneousFinish: { calls: 2, equalReturnedResults: true, persistedRows: 1 },
      otherOwnerFinish: 'denied',
      cleanup: cleanupResult,
      completedHistoryRetained: true,
      syntheticRun: 'scheduled for finally-cleanup',
    }));
  } finally {
    const practiceIds = [...practiceSessions, expiredPractice].map(sqlUuid).join(',') || 'NULL';
    const rankedIds = [...rankedSessions, expiredRanked, historicalRanked].map(sqlUuid).join(',') || 'NULL';
    const cleanup = await psql(`
      DELETE FROM public.quiz_match_results WHERE user_id IN (${ids.map(sqlUuid).join(',')});
      DELETE FROM quiz_private.quiz_practice_sessions
        WHERE session_id IN (${practiceIds}) OR user_id IN (${ids.map(sqlUuid).join(',')});
      DELETE FROM quiz_private.quiz_sessions
        WHERE session_id IN (${rankedIds}) OR user_id IN (${ids.map(sqlUuid).join(',')});
      DELETE FROM public.quiz_players WHERE user_id IN (${ids.map(sqlUuid).join(',')});
      DELETE FROM public.quiz_question_history
        WHERE question_id IN (SELECT id FROM public.quiz_questions WHERE legacy_id LIKE '${prefix}-%');
      DELETE FROM public.quiz_questions WHERE legacy_id LIKE '${prefix}-%';
      DELETE FROM quiz_private.quiz_anon_practice_rate_limits
        WHERE origin_fingerprint IN (
          quiz_private.quiz_fingerprint_practice_origin('${anonymousOrigin}'),
          quiz_private.quiz_fingerprint_practice_origin('${anonymousLowVolumeOrigin}')
        );
      DELETE FROM auth.users WHERE id IN (${ids.map(sqlUuid).join(',')});
    `);
    if (cleanup.code !== 0) {
      console.error('Synthetic fixture cleanup failed:', cleanup.stderr);
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
