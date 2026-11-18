import { spawnSync } from 'node:child_process';
import path from 'node:path';

interface LintCase {
  file: string;
  code: string;
}

type RuleIds = Array<string | null>;

// Raiz do serviço, onde fica o eslint.config.mjs.
const serviceRoot = path.resolve(__dirname, '../../..');

// O ESLint carrega o eslint.config.mjs com import() dinâmico, que a VM do Jest não executa
// sem --experimental-vm-modules. Por isso a API roda num processo Node à parte, uma vez só.
const LINT_TEXT_SCRIPT = `
import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';

const cases = JSON.parse(readFileSync(0, 'utf8'));
const eslint = new ESLint();
const results = [];
for (const { filePath, code } of cases) {
  const [result] = await eslint.lintText(code, { filePath });
  results.push(result.messages.map((message) => message.ruleId));
}
process.stdout.write(JSON.stringify(results));
`;

function lintAll(cases: LintCase[]): RuleIds[] {
  // O filePath não precisa existir: ele só decide qual bloco da config vale.
  const input = cases.map(({ file, code }) => ({ filePath: path.join(serviceRoot, file), code }));
  const child = spawnSync(process.execPath, ['--input-type=module', '--eval', LINT_TEXT_SCRIPT], {
    cwd: serviceRoot,
    input: JSON.stringify(input),
    encoding: 'utf8',
  });
  if (child.status !== 0) {
    throw new Error(`O ESLint falhou no processo filho:\n${child.stderr}`);
  }
  return JSON.parse(child.stdout) as RuleIds[];
}

const DOMAIN_FILE = 'src/domain/event/sample.ts';
const APPLICATION_FILE = 'src/application/commands/sample.ts';
const INFRASTRUCTURE_FILE = 'src/infrastructure/database/sample.ts';

const FRAMEWORK_IMPORTS = ['@nestjs/common', 'drizzle-orm', 'drizzle-orm/pg-core', 'drizzle-kit', 'pg'];

const importOf = (moduleName: string): string => `import '${moduleName}';\n`;

const blockedImports: Array<[string, LintCase]> = [
  ...FRAMEWORK_IMPORTS.flatMap((moduleName): Array<[string, LintCase]> => [
    [`${moduleName} em src/domain/`, { file: DOMAIN_FILE, code: importOf(moduleName) }],
    [`${moduleName} em src/application/`, { file: APPLICATION_FILE, code: importOf(moduleName) }],
  ]),
  [
    'infrastructure/ em src/application/',
    { file: APPLICATION_FILE, code: importOf('../../infrastructure/database/schema') },
  ],
  [
    'application/ em src/domain/',
    { file: DOMAIN_FILE, code: importOf('../../application/commands/create-event') },
  ],
  [
    'infrastructure/ em src/domain/',
    { file: DOMAIN_FILE, code: importOf('../../infrastructure/database/schema') },
  ],
];

const allowedImports: Array<[string, LintCase]> = FRAMEWORK_IMPORTS.map((moduleName) => [
  `${moduleName} em src/infrastructure/`,
  { file: INFRASTRUCTURE_FILE, code: importOf(moduleName) },
]);

const globalEventUsages: Array<[string, LintCase]> = [DOMAIN_FILE, INFRASTRUCTURE_FILE].map((file) => [
  file,
  { file, code: "export const created = new Event('created');\n" },
]);

describe('RNF-14: regra de dependência entre camadas (Princípio VI, R18)', () => {
  const results = new Map<LintCase, RuleIds>();

  beforeAll(() => {
    const cases = [...blockedImports, ...allowedImports, ...globalEventUsages].map(([, lintCase]) => lintCase);
    lintAll(cases).forEach((ruleIds, index) => results.set(cases[index], ruleIds));
  }, 60_000);

  it.each(blockedImports)('RNF-14: import de %s falha o lint', (_name, lintCase) => {
    expect(results.get(lintCase)).toContain('no-restricted-imports');
  });

  it.each(allowedImports)('RNF-14: import de %s passa no lint', (_name, lintCase) => {
    expect(results.get(lintCase)).toEqual([]);
  });

  it.each(globalEventUsages)('RNF-14: o global Event falha o lint em %s (R3)', (_name, lintCase) => {
    expect(results.get(lintCase)).toContain('no-restricted-globals');
  });
});