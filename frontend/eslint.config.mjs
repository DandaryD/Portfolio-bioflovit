/**
 * Configuração do ESLint (flat config) do frontend.
 *
 * Papel no sistema: aplica as regras recomendadas do Next.js
 * (core-web-vitals + TypeScript) para pegar erros de React/hooks e de
 * tipagem antes do build. FlatCompat adapta os presets legados do
 * eslint-config-next ao formato flat atual do ESLint.
 */

import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

// Em módulo ESM não há __filename/__dirname prontos: derivam da
// import.meta.url para o FlatCompat achar os presets relativos ao projeto.
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

// Presets do Next + ignores de artefatos gerados (.next, node_modules e
// o next-env.d.ts gerado pelo Next), que não devem ser lintados.
const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [".next/**", "node_modules/**", "next-env.d.ts"],
  },
];

export default eslintConfig;
