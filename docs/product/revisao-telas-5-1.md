# Revisão das telas da 5.1

Problemas encontrados ao capturar as 19 telas do app no celular (390 px) e no computador (1366 px), com dados de demonstração fictícios. Nenhum perde dados; os três primeiros impedem ou atrapalham o uso.

## Modo mercado com orçamento negativo

Quando o gasto do mês já passou do orçamento mensal, o campo "Orçamento desta compra" vem preenchido com o saldo negativo (ex.: −152,55). O campo só aceita valores a partir de 0, então o navegador recusa o formulário ("deve ser maior ou igual a 0") e a compra não começa até a pessoa apagar o número.

Critérios de aceite:
- Com saldo do mês negativo, tocar em "Iniciar compra" sem mexer no campo abre a sessão de compra.
- Com saldo do mês positivo, o campo continua vindo preenchido com o saldo.
- Um valor negativo digitado à mão continua sendo recusado.

## Conteúdo empurrado para baixo no computador

No computador (760 px ou mais), as telas com pouco conteúdo (Estoque › Locais, Sugestões, Modo mercado, Histórico) começam no meio da tela, com um vão vazio sob o cabeçalho. No celular não acontece.

Critérios de aceite:
- No computador, o conteúdo de qualquer aba começa logo abaixo do cabeçalho, independentemente da quantidade de itens.
- Telas com muito conteúdo continuam rolando normalmente.
- O celular não muda.

## Quadros de preço cortados no computador

No computador, no detalhe de preço do produto, os quadros Último, Mediana, P25, P75, Mínimo e Máximo ficam em 4 colunas mais largas que o diálogo, e o último quadro de cada linha sai cortado à direita.

Critérios de aceite:
- No computador, todos os quadros de preço cabem inteiros dentro do diálogo.
- Os cartões de resumo da Início continuam em 4 colunas no computador.

## R$ 0,00 em produto sem compras

Num produto sem nenhuma compra com preço, o detalhe de preço mostra R$ 0,00 em todos os quadros, como se o preço fosse zero.

Critérios de aceite:
- Sem compras com preço, os quadros mostram "—" e o aviso de histórico insuficiente continua aparecendo.
- Com compras, os valores continuam aparecendo como hoje.

## Fora do escopo

Detalhes menores vistos na mesma revisão, para outro momento: o botão "Cancelar compra" quebra em duas linhas no celular, e no Estoque o nome do produto fica centralizado enquanto o resto do cartão fica à esquerda.
