#!/usr/bin/env node
// Gera um arquivo SQL local para revisão. Este script não cria conexão Supabase.
import { readFile, writeFile, access, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(projectRoot, 'www/data/quiz.js');
const outputPath = resolve(projectRoot, 'supabase/seed/quiz_questions_legacy.sql');
const force = process.argv.includes('--force');

try {
  await access(outputPath);
  if (!force) throw new Error(`O arquivo já existe: ${outputPath}. Revise-o; --force permite substituição explícita.`);
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

const source = await readFile(sourcePath, 'utf8');
const quizModule = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const questions = quizModule.QUIZ_QUESTIONS;
if (!Array.isArray(questions) || questions.length !== 40) {
  throw new Error(`Esperadas exatamente 40 perguntas legadas; recebidas ${questions?.length ?? 'nenhuma'}.`);
}

const sqlString = (value) => `'${String(value ?? '').replaceAll("'", "''")}'`;
const values = questions.map((item, index) => {
  if (!item.question?.trim() || item.options?.length !== 4 ||
      !Number.isInteger(item.correct) || item.correct < 0 || item.correct > 3) {
    throw new Error(`Pergunta legada inválida na posição ${index + 1}.`);
  }
  const legacyId = `legacy-${String(index + 1).padStart(4, '0')}`;
  const options = `${sqlString(JSON.stringify(item.options))}::jsonb`;
  return `  (${sqlString(legacyId)}, ${sqlString(item.question)}, ${options}, ${item.correct}, 'Geral', 'medium', 'published')`;
});

const sql = `-- Gerado de www/data/quiz.js; ids legados dependem da posição original e são estáveis.\n-- Aplicação remota exige revisão e autorização separadas; este arquivo não executa nada.\nINSERT INTO public.quiz_questions (legacy_id, question, options, correct_index, category, difficulty, status)\nVALUES\n${values.join(',\n')}\nON CONFLICT (legacy_id) DO NOTHING;\n`;
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, sql, { flag: force ? 'w' : 'wx' });
process.stdout.write(`Preparado ${outputPath} com ${questions.length} ids legados únicos. Nenhuma conexão remota foi aberta.\n`);
