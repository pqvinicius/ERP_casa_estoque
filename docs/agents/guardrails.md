# Regras do projeto

Restrições além das regras universais do pipeline, tiradas do `AGENTS.md`. Só apertam, nunca afrouxam.

```
protected:
  - package-lock.json          # regenerar com npm, nunca editar à mão
forbidden:
  - dados reais em testes, fixtures, exemplos ou screenshots (nomes de mercados, CNPJs, chaves de NFC-e)
  - dependência de runtime nova sem justificativa (o servidor usa só módulos nativos do Node)
  - regra de negócio em src/server (fica em src/domain)
  - acessar dados direto da camada de domínio sem passar pelo Repository.js
  - expor o servidor à internet pela Tailscale Funnel (acesso só pela rede privada da Tailscale)
notes: cada versão do app exige entrada no CHANGELOG.md e incremento de APP.VERSION/APP.SCHEMA_VERSION quando aplicável (AGENTS.md, critério 8)
```
