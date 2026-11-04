# Manual de Design, Identidade Visual & Diretrizes Criativas · Eletto

> **Documento de Instrução para Designers de Produto (UI/UX), Designers Gráficos e Criativos de Performance.**
> Data de Atualização: Outubro/2026 · Versão 1.0

---

## 1. O Conceito Estético: "Forense Suíço de Alta Densidade"

O Eletto não é um aplicativo comum nem uma rede social. Ele é uma **estação de trabalho pericial e de inteligência estratégica**.

A identidade visual bebe nas fontes do **Design Internacional Suíço (precisão, tipografia austera, alinhamento rigoroso)** combinado à tecnologia de ponta (estilo de interfaces analíticas como *Palantir*, *Bloomberg Terminal*, *Linear* e *Vercel*).

### 1.1 Pilares da Marca para o Design

| Pilar | Como se Expressa Visualmente | O Que Evitar a Todo Custo |
|---|---|---|
| **Fé Pública & Rastreabilidade** | Bordas finas, metadados explícitos, tags de hash SHA-256 em monoespaçado, selos de auditoria sóbrios. | Selos dourados exagerados, fitas 3D de "garantia" ou estética brega de cartório. |
| **Alta Densidade Informativa** | Gráficos compactos, tabelas ricas com zebra sutil, hierarquia tipográfica precisa, dados legíveis de bate-pronto. | Grandes vazios inúteis, layouts infantis com ícones gigantes desproporcionais. |
| **Neutralidade & Sobriedade** | Cores sóbrias (grafite, ardósia, preto azulado), acentos pontuais apenas para destacar anomalias estatísticas. | Cores de partidos políticos em destaque (vermelho vivo, verde-amarelo ufanista ou azul royal saturado). |
| **Autoridade Tecnológica** | Grafos de nós vetoriais refinados, microinterações fluidas, Dark Mode nativo elegante. | Ilustrações cartunescas ("corporate Memphis") ou bonecos sem rosto. |

---

## 2. Sistema de Cores (Design Tokens)

O Eletto foi concebido com foco prioritário em **Dark Mode Institucional**, garantindo conforto visual para advogados e analistas que passam horas examinando tabelas e redes de conexões.

```text
─── PALETA BASE (Fundos e Superfícies) ───
• Fundo Primário (Background):    #090D16 (Azul Noturno Profundo / Black Slate)
• Superfície Elevada (Cards/Panels): #111827 (Cinza Grafite / Slate 900)
• Bordas e Divisórias (Borders):     #1F2937 (Slate 800) e #374151 (Slate 700)
• Texto Primário (Headings/Data):    #F9FAFB (Off-White / Gray 50)
• Texto Secundário (Labels/Meta):    #9CA3AF (Gray 400)

─── CORES DE DESTAQUE INSTITUCIONAL ───
• Azul Forense (Primary Accent):     #2563EB (Royal Blue / Blue 600)
• Ciano Analítico (Secondary Accent): #06B6D4 (Cyan 500 - para conexões de rede e IA)
• Índigo Jurídico (Deep Accent):     #4F46E5 (Indigo 600)

─── CORES SEMÂNTICAS DE AUDITORIA FORENSE ───
• Alerta Crítico (Anomalia Severa):  #EF4444 (Crimson Red / Red 500)
• Atenção / Triangulação Suspeita:   #F59E0B (Amber Gold / Amber 500)
• Regularidade / Conformidade:       #10B981 (Emerald Green / Emerald 500)
• Informação / Prova de Proveniência:#3B82F6 (Blue 500)
```

> **Aviso ao Designer:** O vermelho (#EF4444) e o âmbar (#F59E0B) devem ser usados com extrema parcimônia e apenas para indicar **sinais estatísticos atípicos** (ex.: Sócio-Fornecedor ou Concentração Excessiva de Gastos). Nunca os utilize como cor de botão de ação comum.

---

## 3. Tipografia Institucional

| Uso | Família Tipográfica | Peso | Exemplo de Aplicação |
|---|---|---|---|
| **Títulos e Chamadas (Headings)** | `Inter`, `Geist Sans` ou `Plus Jakarta Sans` | Semibold (600) / Bold (700) | "Dossiê de Inteligência Forense", "Comparativo Eleitoral" |
| **Corpo de Texto (Body)** | `Inter` ou `System UI` | Regular (400) / Medium (500) | Descrições de fatos, pareceres, notas e metadados |
| **Dados Periciais e Criptografia** | `JetBrains Mono` ou `Geist Mono` | Regular (400) / Medium (500) | Hashes SHA-256, CNPJs, CPFs, valores em R$, protocolos e datas |

---

## 4. Iconografia e Elementos Gráficos

- **Biblioteca Oficial:** [Lucide Icons](https://lucide.dev/) (traço linear de 1.5px a 2px de espessura, cantos levemente arredondados).
- **Metáforas Visuais Aprovadas:**
  - 📄 *Dossiê:* Ícone `FileText` com indicador de hash `ShieldCheck` ou `Lock`.
  - ⚖️ *Minuta Jurídica / IA:* Ícone `Scale` combinado sutilmente a `Sparkles` ou `Wand2`.
  - 🕸️ *Grafo de Redes:* Ícones `GitFork`, `Network` ou `Share2`.
  - 🚨 *Sinal de Alerta:* Ícones `AlertTriangle` ou `RadioTower`.
  - 🔍 *Busca / Due Diligence:* Ícone `Search` de traço limpo.

---

## 5. Especificações dos Formatos e Entregáveis

O time de design deve produzir e manter organizados no repositório de criativos (Figma/Drive) as seguintes peças:

### 5.1 Templates para Redes Sociais & Conteúdo (Social Media)

| Peça | Proporção / Dimensão | Objetivo | Requisitos Visuais |
|---|---|---|---|
| **Carrossel Investigativo (Instagram/LinkedIn)** | 1080 x 1350 px (4:5) | Análise aprofundada de um caso de dados públicos | Capa de alto impacto com manchete técnica; lâminas internas com tabelas e gráficos comparativos; última lâmina com CTA claro para consultar no Eletto. |
| **Infográfico de Rede (X / Twitter e LinkedIn)** | 1600 x 900 px (16:9) | Mostrar visualmente o grafo de triangulação de empresas e doadores | Grafo vetorial de nós com conexões legíveis, legenda de cores das entidades (candidato, doador, gráfica) e selo "Auditado por Eletto". |
| **Card "Frente a Frente" (Stories / Reels / Feed)** | 1080 x 1920 px (9:16) ou 1080 x 1080 px (1:1) | Comparar duas candidaturas rivais | Divisão vertical ao meio: Candidato A vs. Candidato B (evolução patrimonial, despesas e doadores em números contrastantes). |

### 5.2 Materiais de Apoio Comercial (Sales Enablement)

1. **One-Pager Executivo (PDF A4 - Formato 210 x 297 mm):**
   - Resumo em 1 página da plataforma, voltado para impressão ou envio por WhatsApp para sócios de escritórios e coordenadores de campanha.
   - Diagramação limpa com 3 colunas, tabela comparativa de planos e QR Code direcionando para a consulta interativa.
2. **Pitch Deck Institucional (Apresentação 16:9 - 1920 x 1080 px):**
   - 10 slides elegantes em Dark Mode para reuniões presenciais e remotas do time comercial (detalhado no documento `04_SALES_ENABLEMENT_ONE_PAGER.md`).
3. **Mockup do Dossiê Pericial com Timbre White-Label:**
   - Imagens em perspectiva do laudo impresso A4 e exibido em iPad Pro / Desktop, mostrando o logotipo personalizado de um escritório de advocacia no topo para demonstrar o valor do plano institucional.

### 5.3 Criativos para Tráfego Pago & Performance (Meta & Google Ads)

- **Foco dos Anúncios:** Nunca faça anúncios genéricos de "conheça o melhor software". Os anúncios devem focar na **dor do tempo perdido** e no **medo de perder o prazo judicial**:
  - *Criativo 1 (O Advogado Sobrecarregado):* Imagem dividida: "3 dias baixando planilhas do TSE manualmente" vs. "Dossiê com SHA-256 e Minuta Pronta em 15 segundos no Eletto".
  - *Criativo 2 (A Armadilha do Fornecedor):* Grafo de rede mostrando um candidato contratando uma empresa aberta há 3 dias. Gancho: *"Você já conferiu os sócios dos fornecedores do seu adversário?"*.

---

## 6. O Que É Proibido no Design do Eletto (Checklist de Rejeição)

- [ ] **Não use fotos de dinheiro vivo, algemas, camburões da polícia ou grades:** Isso rebaixa a percepção do produto para sensacionalismo de tabloide policial.
- [ ] **Não utilize caricaturas ou memes políticos de figuras públicas:** Mantemos postura corporativa rigorosa.
- [ ] **Não sobrecarregue com gradientes neons chamativos:** Nossos acentos são analíticos, não uma festa futurista cyberpunk.
- [ ] **Não oculte fontes nos gráficos:** Toda tabela ou grafo desenhado para publicação externa **deve conter no rodapé:** *"Fonte: Tribunal Superior Eleitoral / Receita Federal · Auditado via Eletto (eletto.app)"*.
