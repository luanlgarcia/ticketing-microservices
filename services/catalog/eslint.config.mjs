// @ts-check
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier/flat';

// Pacotes de framework, banco, broker, validação e log, proibidos no domínio e nos casos de uso.
// Ficam em `patterns`, e não em `paths`, porque `paths` só casa o nome exato
// e o Drizzle é importado por subcaminho (drizzle-orm/pg-core).
const frameworkPackages = [
  '@nestjs/*',
  'drizzle-orm',
  'drizzle-orm/*',
  'drizzle-kit',
  'drizzle-kit/*',
  'pg',
  'pg/*',
  'amqplib',
  'amqplib/*',
  'amqp-connection-manager',
  'amqp-connection-manager/*',
  'class-validator',
  'class-transformer',
  'class-transformer/*',
  'nestjs-pino',
  'pino',
  'pino/*',
];

const frameworkMessage =
  'Domínio e casos de uso não dependem de framework, banco, broker, validação nem log.';

export default defineConfig(
  {
    ignores: ['dist/', 'coverage/', 'drizzle/'],
  },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'Event',
          message:
            'Este é o Event global do Node. Importe o agregado de src/domain/event/event.ts.',
        },
      ],
    },
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: frameworkPackages, message: frameworkMessage },
            {
              group: [
                '**/application',
                '**/application/**',
                '**/infrastructure',
                '**/infrastructure/**',
              ],
              message: 'O domínio não importa casos de uso nem infraestrutura.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: frameworkPackages, message: frameworkMessage },
            {
              group: ['**/infrastructure', '**/infrastructure/**'],
              message: 'Casos de uso não importam infraestrutura; dependem das portas do domínio.',
            },
          ],
        },
      ],
    },
  },
  // Por último: desliga as regras de estilo que brigariam com o Prettier.
  eslintConfigPrettier,
);
