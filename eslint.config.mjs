import nx from '@nx/eslint-plugin';

/**
 * libs/shared é puro e determinístico (AD-001/AD-020): nada de browser, relógio, sorteio
 * nem node. Tempo e semente entram por parâmetro. Testes e fixtures ficam de fora.
 */
const SHARED_PURE_FILES = ['libs/shared/src/**/*.ts'];
const SHARED_PURE_IGNORES = [
  'libs/shared/src/**/*.test.ts',
  'libs/shared/src/**/fixtures/**',
  'libs/shared/src/**/*fixture*.ts',
];

const sharedPurity = {
  files: SHARED_PURE_FILES,
  ignores: SHARED_PURE_IGNORES,
  rules: {
    'no-restricted-globals': [
      'error',
      ...['window', 'document', 'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'fetch'].map((name) => ({
        name,
        message: `libs/shared é puro: \`${name}\` é do client/server. Receba o valor por parâmetro.`,
      })),
    ],
    'no-restricted-syntax': [
      'error',
      {
        selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
        message: 'libs/shared é determinístico: injete `now` em vez de Date.now().',
      },
      {
        selector: "NewExpression[callee.name='Date'][arguments.length=0]",
        message: 'libs/shared é determinístico: `new Date()` sem argumento lê o relógio; injete `now`.',
      },
      {
        selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
        message: 'libs/shared é determinístico: use o RNG com semente em vez de Math.random().',
      },
      {
        selector: "CallExpression[callee.object.name='performance'][callee.property.name='now']",
        message: 'libs/shared é determinístico: injete o relógio em vez de performance.now().',
      },
    ],
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          { group: ['node:*'], message: 'libs/shared roda no browser: nada de módulos do node.' },
          {
            regex: '(^|/)(client|server)(/|$)',
            message: 'libs/shared não depende de client/ nem de server/.',
          },
        ],
      },
    ],
  },
};

/**
 * AD-001: client e server dependem só de libs/shared; libs/shared não depende de ninguém.
 * Os projetos têm tags scope:* nos project.json.
 */
const DEP_CONSTRAINTS = [
  { sourceTag: 'scope:client', onlyDependOnLibsWithTags: ['scope:shared'] },
  { sourceTag: 'scope:server', onlyDependOnLibsWithTags: ['scope:shared'] },
  { sourceTag: 'scope:shared', onlyDependOnLibsWithTags: [] },
];
const boundaries = (allow) => ({
  '@nx/enforce-module-boundaries': ['error', { enforceBuildableLibDependency: false, allow, depConstraints: DEP_CONSTRAINTS }],
});
const moduleBoundaries = [
  { files: ['**/*.ts', '**/*.mts', '**/*.js', '**/*.mjs'], rules: boundaries([]) },
  {
    // As fichas de runa (e os glifos de theme/runes.ts que elas desenham) são pré-renderizadas pelo
    // client/vite.config.ts, que carrega o TS sem o alias @sdq/shared: importam libs/shared/src pelo caminho.
    files: ['client/src/runes/**/*.ts', 'client/src/theme/runes.ts'],
    rules: boundaries(['../../../libs/shared/src/**']),
  },
];

/** E2E espera estado, não relógio: waitForTimeout deixa o teste lento e instável. */
const e2eNoSleep = {
  files: ['e2e/**/*.ts'],
  rules: {
    'no-restricted-properties': [
      'error',
      {
        property: 'waitForTimeout',
        message: 'Espere um estado (expect.poll, waitForFunction, toBeVisible) ou use page.clock, não um tempo fixo.',
      },
    ],
  },
};

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  {
    ignores: ['**/dist', '**/node_modules', '**/.nx', '**/vitest.config.*.timestamp*'],
  },
  sharedPurity,
  ...moduleBoundaries,
  e2eNoSleep,
];
