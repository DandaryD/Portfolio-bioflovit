/**
 * Configuração do Jest para os testes do backend.
 *
 * Papel no sistema: roda a suíte de backend/test/*.spec.ts de forma isolada
 * e determinística — ambiente Node, TypeScript via ts-jest com o mesmo
 * tsconfig do projeto e mocks limpos entre testes (clearMocks), para um
 * teste não contaminar o outro. Nenhum teste conecta em MySQL ou na Yampi:
 * Prisma e fetch são mocks, então a suíte roda em qualquer máquina/CI sem
 * credencial e sem efeito colateral.
 */
/** Testes isolados: nenhum deles conecta em MySQL ou na Yampi. */
module.exports = {
  // Extensões resolvidas nos imports dos testes e do código sob teste.
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  // Só a pasta test/ é varrida: script solto ou build nunca vira "teste".
  roots: ['<rootDir>/test'],
  // Convenção de nome: apenas arquivos *.spec.ts são testes (fixtures.ts,
  // por exemplo, é apoio e não roda sozinho).
  testRegex: '.*\\.spec\\.ts$',
  // Transpila TypeScript na hora com ts-jest, sem etapa de build prévia.
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
  },
  // Ambiente Node puro (API/scripts), sem DOM de navegador.
  testEnvironment: 'node',
  // Limpa chamadas/instâncias dos mocks antes de cada teste.
  clearMocks: true,
};
