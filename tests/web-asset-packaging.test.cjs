const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const WEB_ROOT = path.join(ROOT, 'www');
const ANDROID_GRADLE = fs.readFileSync(
  path.join(ROOT, 'android/app/build.gradle'),
  'utf8'
);

const backupNamePatterns = [
  /^.+\.bak$/i,
  /^.+\.backup(?:[-_.].*)?$/i,
  /^.+\.before-.+$/i,
  /^.+\.candidate(?:[-_.].*)?$/i,
  /^\.backup(?:[-_.].*)?$/i,
];

function isBackupAssetName(name) {
  return backupNamePatterns.some((pattern) => pattern.test(name));
}

function resolveStaticModuleGraph(root, entry) {
  const visited = new Set();
  const missing = [];
  const importPattern = /\b(?:from\s*|import\s*(?:\(\s*)?)["']([^"']+)["']/g;

  function visit(relativePath) {
    const normalizedPath = path.posix.normalize(relativePath);
    if (visited.has(normalizedPath)) return;
    visited.add(normalizedPath);

    const absolutePath = path.join(root, normalizedPath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      missing.push(normalizedPath);
      return;
    }

    const source = fs.readFileSync(absolutePath, 'utf8');
    importPattern.lastIndex = 0;
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1];
      if (!specifier.startsWith('./') && !specifier.startsWith('../')) continue;
      const target = path.posix.normalize(
        path.posix.join(path.posix.dirname(normalizedPath), specifier.split(/[?#]/, 1)[0])
      );
      if (!fs.existsSync(path.join(root, target))) missing.push(target);
      else visit(target);
    }
  }

  visit(entry);
  return { visited, missing: [...new Set(missing)] };
}

function listFiles(root, relative = '') {
  return fs.readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap((entry) => {
    const child = path.posix.join(relative, entry.name);
    return entry.isDirectory() ? listFiles(root, child) : [child];
  });
}

test('a regra Gradle exclui sufixos de backup, sem filtrar nomes com backup no meio', () => {
  assert.doesNotMatch(ANDROID_GRADLE, /include\s+["']\*\*\/\*backup\*["']/);
  for (const marker of ['\\.bak', '\\.backup', '\\.before-', '\\.candidate']) {
    assert.ok(ANDROID_GRADLE.includes(marker), `padrão de backup ausente: ${marker}`);
  }

  for (const backupName of [
    'components.css.backup-20261118',
    'backup.js.before-review.bak',
    '.backup.integrity.candidate.mjs',
    'reader.js.candidate.mjs',
    'legacy.js.bak',
  ]) {
    assert.equal(isBackupAssetName(backupName), true, `${backupName} deve ser filtrado`);
  }

  assert.equal(isBackupAssetName('backup.js'), false);
  assert.equal(isBackupAssetName('chapter-backup.js'), false);
});

test('backup.js é um módulo de produção e não corresponde aos padrões de backup', () => {
  const backupModule = path.join(WEB_ROOT, 'js/utils/backup.js');
  assert.ok(fs.statSync(backupModule).isFile());
  assert.equal(isBackupAssetName(path.basename(backupModule)), false);
});

test('os sufixos reais continuam cobertos sem excluir outros arquivos funcionais', () => {
  const allFiles = listFiles(WEB_ROOT);
  const legacyCandidates = allFiles.filter((relativePath) => {
    const name = path.posix.basename(relativePath);
    return /backup/i.test(name) || /\.bak$/i.test(name) || /\.before-/i.test(name) || /\.candidate/i.test(name);
  });
  const strictCandidates = allFiles.filter((relativePath) =>
    isBackupAssetName(path.posix.basename(relativePath))
  );
  const falsePositives = legacyCandidates.filter((relativePath) => !strictCandidates.includes(relativePath));

  assert.ok(strictCandidates.length > 0, 'deve haver backups reais cobertos pelos sufixos');
  assert.deepEqual(falsePositives, ['js/utils/backup.js']);
  assert.equal(strictCandidates.includes('js/utils/backup.js'), false);
});

test('todos os imports relativos transitivos iniciados em main.js existem em www', () => {
  const { visited, missing } = resolveStaticModuleGraph(WEB_ROOT, 'js/main.js');
  assert.deepEqual(missing, []);
  assert.ok(visited.has('js/utils/backup.js'));
  assert.ok(visited.size > 1, 'o grafo deve incluir módulos transitivos');
});
