# Validação

Comandos que o pipeline roda antes de abrir um PR. Não há lint nem typecheck separados: `npm test` já inclui a checagem estática (`npm run check`). O TypeScript do servidor roda direto pelo Node, sem etapa de compilação.

```
test: npm test                 # checagem estática + domínio (mock e SQLite) + HTTP + lógica do frontend
e2e: npm run test:e2e          # obrigatório quando a interface muda (AGENTS.md, critério 9)
pr_size_budget: 500            # máximo de linhas de produção alteradas por PR (testes, fixtures, gerados e lockfile não contam)
guidelines: AGENTS.md          # lido antes de qualquer implementação
```
