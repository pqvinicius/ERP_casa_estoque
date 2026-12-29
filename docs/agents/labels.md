# Labels

Papel de cada label no pipeline → label real do repositório. Só existem as labels padrão do GitHub; os papéis marcados `unresolved` não têm label correspondente e precisam ser criados no GitHub (o pipeline nunca cria labels sozinho) ou mapeados antes do uso.

```
ready-for-agent:    unresolved
in-progress:        unresolved
in-review:          unresolved
needs-human:        unresolved
category:feature:   enhancement
category:fix:       bug
category:obs:       unresolved
category:dx:        unresolved
category:refactor:  unresolved
category:migration: unresolved
category:doc:       documentation
chaos:passed:       unresolved
chaos:found-bugs:   unresolved
required:           []          # nenhum workflow em .github/workflows/ exige label no PR
```
