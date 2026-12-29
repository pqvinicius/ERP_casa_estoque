# Casa — Estoque e Compras

Linguagem do domínio do app: o estoque doméstico, as compras e quem os mantém. Uma instalação do app serve a uma única **Casa**.

## Language

**Casa**:
O conjunto de pessoas que compartilham um mesmo estoque e as mesmas compras. Cada **Casa** roda e guarda os próprios dados; nada é compartilhado entre Casas.
_Avoid_: Conta, tenant, família (quando usado como unidade de dados)

**Morador**:
Uma pessoa da **Casa** que usa o app. Toda ação que muda o estoque, as compras ou a lista fica registrada com o **Morador** que a fez.
_Avoid_: Usuário, membro, conta
