# Frente: web (produto)

## Estado atual
- Next.js 16 + React 19 + Tailwind v4, App Router, leitura via `pg`.
- Módulos: busca, perfil do político (finanças, bens, emendas, redes, sinais), perfis CPF/CNPJ, grafo de conexões
  (`@xyflow/react` + `d3-force`), ranking de bens, emendas, comparador "Frente a Frente", páginas de sinais
  (doação circular, sócio-fornecedor, despesa desproporcional, discurso, análise IA), dossiê (`/politico/[id]/dossie`),
  bancada de minuta jurídica com Gemini (`/peca-juridica`).
- Dossiê hoje = impressão A4 do navegador; não há PDF gerado no servidor.
- Produção: Oracle Cloud VM atrás de nginx (ver `infra.md`).

## Arquivos-chave
`web/src/lib/queries.ts` (todas as leituras), `web/src/app/politico/[id]/*`, `web/src/components/{dossie,comparador,graph,juridico}/*`,
`web/src/app/api/*`

## Decisões vigentes
- Server Components por padrão; `<Suspense>` por seção no perfil.
- Todo dado exibe sua proveniência.
- Design "forense suíço" de alta densidade (`docs/comercial/01_MANUAL_DESIGN_E_IDENTIDADE.md`).

## Próximos passos
0. (da sessão saas de 2026-12-08) **Zerar o lint**: 38 erros e 19 avisos, a maioria `no-explicit-any`, inclusive em `web/scripts/*.js`, `gemini.ts` e componentes.
   **Lentidão da home**: `/` levou de 6 a 24 s em produção (`/planos` leva ~1 s); medir as consultas dos contadores antes de mexer.
1. **Dividir `queries.ts` por domínio** (`lib/queries/{person,finance,graph,signals,ranking,comparator,search}.ts`
   + `index.ts` reexportando). É o maior consumidor de tokens do repo. Fazer em sessão própria, sem mudar comportamento, conferindo com `build`.
2. Exportação PDF pericial no servidor (hash SHA-256 + carimbo), prioridade alta em `DOCUMENTACAO_SISTEMA.md` §4.
   Hoje o dossiê sai só pela impressão A4 do navegador.
3. Exportação real XLSX/CSV do `ExportProButton`.
4. Exportação do relatório do comparador.
5. Limpeza: remover `bun.lock` (o projeto usa npm), `out.log`, nota de `better-sqlite3` no `web/README.md`.

## Dúvidas em aberto
(nenhuma)

## Log
- 2026-12-01: arquivo criado na migração para o Claude Code (mapeamento inicial).
- 2026-12-02: confirmado que o dossiê é impressão A4 do navegador; PDF no servidor segue pendente.
