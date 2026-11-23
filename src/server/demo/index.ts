// Only `src/server/painel/repositorio.ts` may import this module (ESLint, AC-2).
// Screens read the demo credentials hint from `Painel.credenciaisDemo`, never from here.
export { criarPainelDemo, type OpcoesDemo } from "./painel-demo";
export { CREDENCIAIS_DEMO } from "./fixtures";
