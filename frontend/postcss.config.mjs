/**
 * Configuração do PostCSS: habilita o plugin do Tailwind CSS v4
 * (@tailwindcss/postcss), que processa o CSS global e gera os utilitários
 * usados pelos componentes. Sem outros plugins: nada de autoprefixer
 * manual nem transforms extras neste projeto.
 */

// Objeto de configuração lido pelo Next.js no build/dev; o plugin do
// Tailwind roda sem opções (tema via CSS, no padrão da v4).
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
