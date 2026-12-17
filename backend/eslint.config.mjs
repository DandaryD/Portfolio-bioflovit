/**
 * Configuração de lint do backend (ESLint flat config + typescript-eslint).
 *
 * Papel no sistema: trava qualidade e segurança básica do código TypeScript
 * (src, test e prisma) antes de build/deploy — sem any explícito, sem
 * variáveis mortas, igualdade estrita e nada de console.log solto em
 * produção (warn/error são permitidos para diagnóstico). É a mesma régua
 * para código, testes e seed.
 */
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // Saídas geradas e dependências ficam fora do lint: não são código nosso.
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**'],
  },
  // Regras principais sobre todo o TypeScript do backend, a partir do
  // preset recomendado do typescript-eslint, com ajustes abaixo.
  {
    files: ['src/**/*.ts', 'test/**/*.ts', 'prisma/**/*.ts'],
    extends: [tseslint.configs.recommended],
    // O backend compila para CommonJS (NestJS) com sintaxe ES2022.
    languageOptions: {
      sourceType: 'commonjs',
      parserOptions: {
        ecmaVersion: 2022,
      },
    },
    // any explícito é erro (força tipar a fronteira com JSON externo);
    // variável/argumento não usado é erro, exceto prefixados com "_"
    // (descarte intencional); consistent-type-imports desligado porque o
    // Nest usa imports de tipo em runtime (injeção de dependência);
    // eqeqeq exige ===/!==; console só warn/error.
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'off',
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  // Exceção pontual e justificada abaixo: o seed é CLI e imprimir o
  // resultado (admin criado/já existente) é exatamente a função dele.
  {
    // Seed é um script de linha de comando: imprimir o resultado é o objetivo.
    files: ['prisma/seed.ts'],
    rules: { 'no-console': 'off' },
  },
);
