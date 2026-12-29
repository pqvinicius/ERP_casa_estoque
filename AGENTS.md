# Instruções para agentes

> **Está ajudando alguém a INSTALAR ou USAR o app?** Siga o [`INSTALAR-COM-IA.md`](INSTALAR-COM-IA.md) e pare por aqui: as regras abaixo são para quem vai **alterar o código**.

## Regra de arquitetura obrigatória

Não aceite nem produza uma implementação monolítica (um arquivo de servidor e um único HTML com CSS e JavaScript embutidos) quando houver separação lógica possível.

Este projeto já possui tamanho suficiente para que essa concentração seja dívida técnica. Modularização é critério de aceite, não preferência estética.

- `src/domain/code.js` é uma fachada fina de endpoints públicos (toda função sem `_` no fim vira `POST /api/<função>`).
- Regras de negócio ficam no arquivo `.js` do domínio correspondente, em `src/domain`.
- `src/web/Index.html` é apenas shell de composição; marcação, estilos, estado/API, renderização, ações e inicialização ficam nos parciais existentes.
- `src/server` (TypeScript) é infraestrutura: HTTP, autenticação, SQLite e os serviços que o domínio usa. Regra de negócio não entra aqui.
- Crie um novo módulo quando uma responsabilidade nova não se encaixar claramente nos atuais.
- Não duplique helpers nem acesse dados direto da camada de domínio; use o `Repository.js`.
- Preserve o carregamento em batch, os IDs estáveis, a trava nas mutações (`withDocumentLock_`) e o histórico de movimentações.
- Sem dependências de runtime novas sem justificativa (o servidor usa só módulos nativos do Node).
- Use os termos do [`GLOSSARY.md`](GLOSSARY.md) e registre decisões difíceis de reverter em `docs/adr/`.
- Nunca use dados reais em testes, exemplos ou screenshots.

Uma alteração só está concluída quando:

1. todos os arquivos referenciados existem;
2. chamadas do frontend possuem endpoint correspondente;
3. `setupApp()` continua idempotente;
4. `healthCheck()` não introduz novos problemas;
5. os fluxos afetados funcionam em viewport mobile e desktop;
6. não há texto com codificação corrompida;
7. o README é atualizado se a arquitetura ou instalação mudar;
8. o `CHANGELOG.md` recebe uma entrada da versão (o que mudou, migração e implantação necessárias) e `APP.VERSION`/`APP.SCHEMA_VERSION` são incrementados quando aplicável;
9. `npm test` passa (domínio no mock e no servidor real, servidor HTTP, lógica do frontend) e, se a interface mudou, `npm run test:e2e`.

## Agent skills

This project is configured for the ship-it pipeline.
Role config lives in docs/agents/ (tracker, labels, reviewer, notifier, validation, observability).
Skills must read it instead of asking. Learned project rules are written back there.
Conversation language: pt-BR (source of truth: docs/agents/language.md).
