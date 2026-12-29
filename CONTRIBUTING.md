# Como contribuir

Obrigado pelo interesse! Issues e pull requests são bem-vindos.

## Antes de começar

- Leia o [`README.md`](README.md) (arquitetura e regras de negócio) e o [`AGENTS.md`](AGENTS.md): as regras de arquitetura valem para pessoas e para agentes de IA.
- Para mudanças grandes, abra uma issue antes para combinar a abordagem.

## Ambiente local

Requisitos: **Node.js 22.18+**. Não há dependências de runtime: o servidor usa só módulos nativos do Node (`node:http`, `node:sqlite`).

```bash
npm start         # servidor em http://127.0.0.1:8787 (dados em ./data)
npm test          # verificação estática + domínio (mock e servidor real) + servidor HTTP + lógica do frontend
npm run test:e2e  # opcional: E2E no Chromium contra o servidor real (exige Playwright; veja dev/e2e.js)
npm run casa -- healthCheck   # roda uma função de manutenção sobre os dados (com o servidor parado)
```

Para testar no celular, use uma pasta de dados separada (`CASA_DATA_DIR=./data-dev CASA_PORT=8788 npm start`) e `tailscale serve --bg 8788`.

## Regras do projeto

- **Modularidade é critério de aceite** (`AGENTS.md`): `src/domain/code.js` é fachada fina; regra de negócio no `.js` do domínio; acesso a dados só via `Repository.js`; `src/server` é infraestrutura; frontend em parciais por responsabilidade.
- Mutations devolvem **deltas**; nunca chame `getAppData()` depois de uma mutation.
- Nenhuma importação externa altera o estoque sem revisão do usuário.
- **Sem APIs pagas** e sem segredos no código, na planilha ou no frontend.
- **Nunca use dados reais** em testes, exemplos ou screenshots (chaves de NFC-e, CNPJ/CPF, nomes de mercados, endereços). Use valores sintéticos.

## Checklist do pull request

1. `npm test` passa (e, se você mexeu na interface, `npm run test:e2e`).
2. Funciona em celular (360 px) e desktop.
3. `setupApp()` continua idempotente e `healthCheck()` não traz problemas novos.
4. `CHANGELOG.md` tem a entrada da versão (o que mudou, migração, implantação) e `APP.VERSION`/`APP.SCHEMA_VERSION` em `src/domain/Config.js` foram incrementados quando aplicável. O `static-check` confere versão e contagem de testes na documentação.
5. Textos de ajuda (`src/web/Scripts_Help.html`) atualizados se uma regra mudou.
6. Termos novos do domínio no `GLOSSARY.md`; decisões difíceis de reverter em `docs/adr/`.

Ao contribuir, você concorda em licenciar sua contribuição sob a [licença MIT](LICENSE) do projeto.
