# Como contribuir

Obrigado pelo interesse! Issues e pull requests são bem-vindos.

## Antes de começar

- Leia o [`README.md`](README.md) (arquitetura e regras de negócio) e o [`AGENTS.md`](AGENTS.md): as regras de arquitetura valem para pessoas e para agentes de IA.
- Para mudanças grandes, abra uma issue antes para combinar a abordagem.

## Ambiente local

Requisitos: **Node.js 20+**. Não há dependências de runtime: o app roda no Google Apps Script.

```bash
npm test          # verificação estática + testes do backend (mock do Apps Script) + lógica pura do frontend
npm run test:e2e  # opcional: E2E no Chromium (exige Playwright instalado; veja dev/e2e.js)
```

Para testar no Apps Script de verdade, crie a sua própria instalação de testes (ver *Self-hosting* no README) e use `npm run push`.

## Regras do projeto

- **Modularidade é critério de aceite** (`AGENTS.md`): `code.gs` é fachada fina; regra de negócio no `.gs` do domínio; acesso ao Sheets só via `Repository.gs`; frontend em parciais por responsabilidade.
- Mutations devolvem **deltas**; nunca chame `getAppData()` depois de uma mutation.
- Nenhuma importação externa altera o estoque sem revisão do usuário.
- **Sem APIs pagas** e sem segredos no código, na planilha ou no frontend.
- **Nunca use dados reais** em testes, exemplos ou screenshots (chaves de NFC-e, CNPJ/CPF, nomes de mercados, endereços). Use valores sintéticos.

## Checklist do pull request

1. `npm test` passa (e, se você mexeu na interface, `npm run test:e2e`).
2. Funciona em celular (360 px) e desktop.
3. `setupApp()` continua idempotente e `healthCheck()` não traz problemas novos.
4. `CHANGELOG.md` tem a entrada da versão (o que mudou, migração, implantação) e `APP.VERSION`/`APP.SCHEMA_VERSION` em `Config.gs` foram incrementados quando aplicável. O `static-check` confere versão e contagem de testes na documentação.
5. Textos de ajuda (`Scripts_Help.html`) atualizados se uma regra mudou.

Ao contribuir, você concorda em licenciar sua contribuição sob a [licença MIT](LICENSE) do projeto.
