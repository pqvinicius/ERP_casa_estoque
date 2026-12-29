# Revisão

Nenhum bot de revisão está configurado (sem `.coderabbit.yaml` e sem revisões de bots nos PRs). O agente faz a autorrevisão em dois eixos (padrões do `AGENTS.md` e critérios do card) antes de abrir o PR; o merge é sempre humano.

```
reviewer: self-review
watch: off
escalation: none
```
