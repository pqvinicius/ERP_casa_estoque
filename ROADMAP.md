# Roadmap

Ordem acordada. Nenhuma fase começa antes do gate da fase anterior. **Não otimizar sem dados de P50/P95.**

## Gate v3.2 — produção (em andamento)

`migrateToLatestVersion()` → `healthCheck()` → `runRegressionTests()` ✅ 44/44 (2026-09-29) → nova implantação → uso real → **baseline P50/P95**.

Coleta: **Configurações › Diagnóstico › Baseline de performance** (amostras persistidas no aparelho; status só aparece com ≥ 20 amostras por operação; botão *Copiar relatório*). Complemento servidor: `runPerformanceBenchmark()` no editor.

| Métrica | Meta | Medido em |
|---|---|---|
| UI otimista (clique → pintura) | P95 < 300 ms | cliente |
| adjustStock | P50 < 1 s · P95 < 2,5 s | cliente (inclui transporte) |
| saveMarket / saveSettings / finalizePurchase | P95 < 2,5 s | cliente |
| Boot (abrir → tela pronta) | P50 < 2 s · P95 < 4 s | cliente |

Leitura do resultado: se o total do cliente estiver alto mas o servidor baixo, o gargalo é o **transporte** (`google.script.run`), que não se resolve otimizando `.gs` — só reduzindo o número de chamadas (já agrupadas) ou com cache local (v4). Se o servidor estiver alto, a quebra por etapa (`lockWait`, `readProducts`, `writeStock`, `syncSmartList`, `writeMovement`, `unlockFlush`) indica onde atacar. `adjustStock` com 3–4 s de backend e UI instantânea é utilizável, **desde que** o app não seja fechado com ajustes pendentes (o envio ao ocultar a página é best-effort).

## v3.3 — Analytics materializado
Tabelas `PRODUCT_STATS` (incluir `last_unit_price`, `median_unit_price`, `p25/p75_unit_price`, `comparison_unit`), `MONTHLY_STATS`, `CATEGORY_STATS`, `MARKET_STATS` (campos definidos no PR de planejamento). Home e detalhes leem poucas linhas em vez de `COMPRAS` inteira.
Pontos de projeto a decidir antes de codar:
- **Atualização**: incremental na confirmação de compra (só produtos/mês tocados) + reconstrução completa idempotente (`rebuildStats()`) para correção. Mediana/percentis exigem o histórico do produto — ler `COMPRAS` filtrado custa uma leitura da aba; aceitável na finalização, não no `+`/`−`.
- **Staleness**: estatísticas fora do caminho de estoque; nunca bloquear `adjustStock`.
- `MARKET_STATS` mede **gasto**, não preço.

## ✅ v3.2.2 — Preço por kg / L / unidade (entregue)
Base para v3.3–v3.5: estatísticas e comparações devem usar `preco_por_unidade` quando o produto tiver `unidade_comparacao`.

## v3.4 — Price Intelligence
Faixa por produto (≤ P25 baixo, P25–P75 normal, ≥ P75 alto) somente com `n ≥ 4` (idealmente mais). Tela do produto com último preço, variação vs. compra anterior, faixa e últimas compras por mercado. Ressalva: sem ajuste de inflação, históricos longos tendem a classificar preços recentes como "altos"; considerar janela móvel (ex.: 12 meses).

## v3.5 — Comparação correta entre mercados
Cesta comparável: somente produtos comprados em ambos os mercados, preço = mediana recente por mercado **na mesma janela de tempo**; exibir "baseada em N produtos comuns" e não comparar com N pequeno.

## v3.6 — Consumo aparente e cobertura
Consumo aparente = quantidade comprada / período observado (compra ≠ consumo). Cobertura = estoque / consumo; déficit até a próxima compra → quantidade sugerida.

## v3.7 — Lista inteligente 2.0
Um item por produto com `reasons = [ESTOQUE_BAIXO, RECORRENCIA, PREVISAO, MANUAL]` e quantidade = máximo das sugestões; sem duplicar item.

## v3.8 — Home inteligente
No máximo 5 insights (pode acabar, preço abaixo do histórico, orçamento, faltará antes da próxima compra).

## v4 — Local-first
- **v4.0** IndexedDB: render instantâneo do cache local, sync em seguida.
- **v4.1** Sync incremental por `updated_at`/`version` (`last_sync_at` → somente alterados).
- **v4.2** Concorrência: `expected_version` → `CONFLICT` para **escritas absolutas** (editar produto, zerar, configurações). Ajustes de estoque por **delta** comutam e não devem gerar conflito — manter a semântica atual de delta.
- **v4.3** Outbox local com `operation_id` idempotente (o servidor precisa deduplicar por `operation_id` antes de habilitar reenvio automático).
- **v4.4** Cestas (compra mensal, rápida, churrasco, limpeza, pet) → "Adicionar cesta à lista".

## Arquitetura futura (sem pressa)
`Repository.gs` já isola o Sheets. Se o Sheets virar gargalo: `Service → Repository → {GoogleSheetsRepository, FirestoreRepository}` sem reescrever regras de negócio.
