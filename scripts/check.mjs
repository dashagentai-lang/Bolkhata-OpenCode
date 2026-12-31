import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const REQUIRED_FILES = [
  'package.json',
  'index.html',
  'styles/tokens.css',
  'styles/app.css',
  'app/icons.js',
  'app/appearance.js',
  'app/main.js',
  'app/state.js',
  'app/voice.js',
  'lib/i18n.js',
  'lib/settings.js',
  'lib/format.js',
  'lib/phone.js',
  'lib/report.js',
  'lib/bankreport.js',
  'lib/ledgerScan.js',
  'lib/auth.js',
  'lib/db/repository.js',
  'lib/providers/http.js',
  'lib/providers/prompts.js',
  'lib/providers/index.js',
  'lib/speech/speak.js',
  'lib/speech/recognize.js',
  'lib/speech/recorder.js',
  'scripts/opencode-proxy.mjs',
  'icons/icon.svg',
  'manifest.webmanifest',
  'sw.js',
  'scripts/serve.mjs',
  'scripts/check.mjs',
  'README.md'
];

const SKIP_DIRS = new Set(['.git', 'node_modules', 'prompts']);
const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.html', '.json', '.webmanifest', '.svg', '.md', '.txt', '.yml', '.yaml']);
const CODE_PREFIXES = ['app/', 'lib/', 'styles/'];
const CODE_FILES = new Set(['index.html', 'sw.js']);

// Built from fragments so this sanity-check file never flags itself.
const SECRET_RULES = [
  { label: 'API key (gsk_)', pattern: new RegExp(`${'g'}${'s'}${'k'}${'_'}[A-Za-z0-9]`) },
  { label: 'API key (sk-)', pattern: new RegExp(`(?:^|[^A-Za-z0-9])${'s'}${'k'}-[A-Za-z0-9_-]{8,}`) },
  { label: 'Google API key (AIza)', pattern: new RegExp(`${'A'}${'I'}${'z'}${'a'}[0-9A-Za-z_-]{10,}`) },
  { label: 'private key block', pattern: new RegExp(`-----BEGIN [A-Z ]*${'PRIVATE'} KEY-----`) }
];

async function walk(dir, files = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      await walk(path.join(dir, entry.name), files);
    } else if (entry.isFile()) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

function toPosix(relativePath) {
  return relativePath.split(path.sep).join('/');
}

async function main() {
  const problems = [];

  for (const relativePath of REQUIRED_FILES) {
    try {
      const info = await stat(path.join(ROOT, relativePath));
      if (!info.isFile()) {
        problems.push(`Missing required file: ${relativePath}`);
      } else if (info.size === 0) {
        problems.push(`Required file is empty: ${relativePath}`);
      }
    } catch {
      problems.push(`Missing required file: ${relativePath}`);
    }
  }

  const allFiles = await walk(ROOT);
  const textFiles = allFiles.filter((file) => TEXT_EXTENSIONS.has(path.extname(file).toLowerCase()));

  for (const file of textFiles) {
    const relativePath = toPosix(path.relative(ROOT, file));

    if (path.extname(file).toLowerCase() === '.json' || file.endsWith('.webmanifest')) {
      try {
        JSON.parse(await readFile(file, 'utf8'));
      } catch (error) {
        problems.push(`Invalid JSON in ${relativePath}: ${error.message}`);
      }
    }

    const content = await readFile(file, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of SECRET_RULES) {
        if (rule.pattern.test(line)) {
          problems.push(`Possible secret (${rule.label}) in ${relativePath}:${index + 1}`);
        }
      }
    });
  }

  const codeFiles = allFiles
    .map((file) => toPosix(path.relative(ROOT, file)))
    .filter((relativePath) => {
      if (!TEXT_EXTENSIONS.has(path.extname(relativePath).toLowerCase())) return false;
      return CODE_FILES.has(relativePath) || CODE_PREFIXES.some((prefix) => relativePath.startsWith(prefix));
    })
    .sort();

  let totalLines = 0;
  const lineCounts = [];
  for (const relativePath of codeFiles) {
    const content = await readFile(path.join(ROOT, relativePath), 'utf8');
    const count = content.split(/\r?\n/).length;
    totalLines += count;
    lineCounts.push({ relativePath, count });
  }

  console.log('Bol Khata — sanity check');
  console.log('-------------------------');
  console.log(`Required files: ${REQUIRED_FILES.length - problems.filter((p) => p.startsWith('Missing required')).length}/${REQUIRED_FILES.length} present`);

  console.log('\nApp code lines:');
  for (const { relativePath, count } of lineCounts) {
    console.log(`  ${String(count).padStart(5)}  ${relativePath}`);
  }
  console.log(`  ${String(totalLines).padStart(5)}  total`);

  if (problems.length > 0) {
    console.error(`\nFound ${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  console.log('\nAll checks passed.');
}

main().catch((error) => {
  console.error('Check failed unexpectedly:', error);
  process.exit(1);
});
