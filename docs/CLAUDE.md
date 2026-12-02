# docs/ — documentação (frentes: negócio, jurídico e referência técnica)

Estado das frentes: `docs/frentes/`. Índice geral: `docs/README.md`.

## Confiabilidade dos documentos
- **Vigentes**: `COMO_FUNCIONA.md` (ETL, proveniência, regras), `MVP.md`, `MDV.md`, `04_JURIDICO_LGPD_E_COMPLIANCE.md`, `comercial/*`.
- **Parcialmente desatualizados**: `DOCUMENTACAO_SISTEMA.md` e `COMERCIAL_E_ESCALA.md` (citam Stripe; preços divergem do código),
  `02_ARQUITETURA_TECNICA_E_INFRA.md` e `03_ROADMAP_PRODUTO_E_FEATURES.md` (planos antigos: Hetzner, Clerk, Asaas).
- **Não usar como referência de código**: `DOCUMENTACAO_FRONTEND.md` (cópias antigas de arquivos).
- Em conflito, vale o código e a seção "Fonte da verdade" do `CLAUDE.md` da raiz.

## Ao editar ou criar documentos
- Edite o documento existente em vez de criar um novo sobre o mesmo tema. Não duplique conteúdo entre docs: referencie.
- Links internos relativos (`[MVP](MVP.md)`), nunca `file:///c:/...`.
- Conteúdo público (posts, one-pager, pitch, scripts de venda, pautas): use a skill `conteudo-comercial` e passe pelo subagente `revisor-compliance` antes de entregar.
- Exemplos com políticos reais: equilibre espectros ou use casos já julgados (`comercial/00_*` §2).
- Leia documentos longos por seção (Grep pelo título `## `), não inteiros.
