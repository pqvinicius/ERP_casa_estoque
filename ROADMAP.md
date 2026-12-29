# Roadmap

Versão atual: `5.1.1` · schema 16. Sequência acordada (itens do plano de evolução, exceto **13 — receitas** e **14 — validade/lotes**, descartados pelo dono do produto).

> Regra: cada versão só é considerada entregue com testes automatizados verdes, documentação alinhada (`node dev/static-check.js`) e entrada no `CHANGELOG.md`.

## Gate de produção da fase 3.2 (ação do usuário)

Automático (feito a cada versão): `node dev/static-check.js`, `node dev/run-gas-tests.js`, `node dev/run-frontend-tests.js`, E2E.

No projeto real, uma vez por versão publicada:
1. `migrateToLatestVersion()` → `ok: true`, `avisos: []`;
2. `healthCheck()` → `ok: true`;
3. `runRegressionTests()` → `failed: 0` (contagem atual no README);
4. nova versão da implantação;
5. uso real por alguns dias → *Configurações › Diagnóstico › Copiar relatório* (P50/P95 e taxa de falha).

| Métrica | Meta | Medido em |
|---|---|---|
| UI otimista (clique → pintura) | P95 < 300 ms | cliente |
| adjustStock | P50 < 1 s · P95 < 2,5 s | cliente (inclui transporte) |
| saveMarket / saveSettings / finalizePurchase | P95 < 2,5 s | cliente |
| Boot (abrir → tela pronta) | P50 < 2 s · P95 < 4 s | cliente |
| Taxa de falha por endpoint | < 2% | cliente |

**Ainda pendente do gate:** relatório real de P50/P95 (só pode ser coletado no app publicado). Otimizações de tempo continuam bloqueadas até esses dados.

## Sequência

| Versão | Escopo | Status |
|---|---|---|
| 3.2.10 | Governança: docs×versão×testes automatizado, feature flags, DEV/PROD, desfecho das chamadas | ✅ |
| 3.3 | Analytics materializado: `PRODUCT_STATS`, `MONTHLY_STATS`, `CATEGORY_STATS`, `MARKET_STATS` | ✅ |
| 3.4 | Price Intelligence (janelas 3/6/12 m, mediana, faixa), orçamento por categoria, projeção do mês, compras fora do padrão | ✅ |
| 3.5 | Preço por mercado com amostra + comparador de cesta (cobertura "N de M produtos") | ✅ |
| 3.6 | Consumo aparente, cobertura, data provável de falta | ✅ (entregue junto na 3.6.0) |
| 3.7 | Lista inteligente 2.0: múltiplos motivos, quantidade = máximo das necessidades | ✅ (entregue junto na 3.6.0) |
| 3.8 | Home inteligente: até 5 avisos | ✅ (entregue junto na 3.6.0) |
| 3.9 | Cestas, consumo/descarte semânticos, desperdício, local do produto | ✅ |
| 3.10 | Desfazer, histórico de importações, revisar só pendências, aprendizado OCR por mercado | ✅ |
| 4.0 | IndexedDB: abrir com dados locais e sincronizar | ✅ |
| 4.1 | Sync incremental (`getChangesSince`) | ✅ (entregue junto na 4.0.0) |
| 4.2 | Concorrência: `expected_version` → `CONFLICT` em escritas absolutas (deltas de estoque continuam comutativos) | ✅ (entregue na 4.3.0) |
| 4.3 | Outbox offline com `operation_id` idempotente | ✅ |
| 4.4 | Unidade de estoque: embalagem de compra ≠ unidade de consumo (UNIDADE, CONTAGEM, ESTIMADA, MEDIDA) | ✅ |
| 4.5 | Estoque › Locais: itens, quantidades e o que está acabando em cada local | ✅ |
| 4.6 | Revisão de importação 2.0: tratamento por item claro (já registrado × ignorar) e impacto no estoque antes de confirmar | ✅ |
| 4.7 | Ajuda contextual (?) centralizada: catálogo único com 29 tópicos verificados contra as regras do código | ✅ |
| 4.8 | Open source: licença MIT, self-hosting com `clasp`, acesso seguro por padrão e modo família | ✅ (última versão Apps Script, tag `v4.8-appscript`) |
| 5.0 | Servidor local: Node.js + SQLite no computador da Casa, acesso pela Tailscale, mesma lógica e mesmos testes (ADR 0001) | ✅ |
| 5.1 | Executável de dois cliques (Windows, macOS, Linux), acesso pelo celular e iniciar com o computador pela tela; instalação com ajuda de IA | ✅ |
| 5.2 | PWA: manifest, ícone, Service Worker; app abre sem o servidor (ADR 0002) | ⏳ |
| 5.3 | Offline completo: fila para tudo exceto editar cadastro e importar cupom; conflitos pelas regras do ADR 0003 | ⏳ |
| 5.4 | Morador registrado em cada movimentação, compra e item da lista, e mostrado no histórico | ⏳ |
| 5.5 | Importador do `.xlsx` exportado da planilha da versão 4.8 | ⏳ |
| 5.6 | `docker compose` para quem tem servidor em casa; pasta de backup configurável; QR code sem internet | ⏳ |

## Decisões e ressalvas

- **Janelas de preço** (3/6/12 meses) em vez do histórico inteiro: sem ajuste de inflação, o histórico longo faria todo preço novo parecer alto.
- **Amostra sempre visível**: nenhuma afirmação do tipo "mercado X é mais barato" com 1 observação; faixas de preço exigem n ≥ 4.
- **Consumo aparente ≠ consumo**: baseado em compras registradas; sempre exibido com esse aviso.
- **Service Worker / PWA (item 26):** era impossível no Apps Script (iframe em `*.googleusercontent.com`). Com o servidor próprio da 5.0, passa a ser a versão 5.1.
- **Arquitetura (item 27)**: domínio → serviços → `Repository.js`. Na 5.0, a camada de dados passou do Google Sheets para SQLite sem mudar o domínio (ver `docs/adr/`).

## Próximos passos possíveis (não planejados)

- Fila offline para itens de lista (exige ids temporários e reconciliação de duplicados).
- Concorrência otimista também para configurações, categorias e mercados (hoje: último a salvar vence; risco baixo em uso doméstico).
- Coletar o baseline real de P50/P95 da fase 4 (*Diagnóstico › Copiar relatório*) antes de qualquer otimização adicional.
