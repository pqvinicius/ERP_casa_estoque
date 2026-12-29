# Labels

Papel de cada label no pipeline → label real do repositório. As labels de estado foram criadas com aprovação; os papéis marcados `unresolved` ainda não têm label correspondente e precisam ser criados no GitHub (o pipeline nunca cria labels sem aprovação) ou mapeados antes do uso.

```
ready-for-agent:    ready-for-agent
in-progress:        in-progress
in-review:          in-review
needs-human:        needs-human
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
