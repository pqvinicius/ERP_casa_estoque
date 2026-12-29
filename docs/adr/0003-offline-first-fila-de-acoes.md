# Offline-first: fila de ações no celular, enviada quando o PC volta

O PC da **Casa** nem sempre está ligado, e o lugar onde o app mais importa (o mercado) é justamente onde ele não está. Por isso o celular registra numa fila tudo o que o **Morador** faz e envia ao PC quando ele volta. As exceções são editar o cadastro de um produto e importar cupom, que exigem o PC ligado.

Regras de conflito:
- **ajustes de estoque** se somam;
- **compras** só acrescentam;
- **na lista**, vence a ação com o horário mais recente do **celular** (com o relógio de cada aparelho conferido contra o do PC a cada sincronização);
- **compra de produto arquivado** em outro aparelho reativa o produto, com aviso, porque a compra aconteceu no mundo real.

## Considered Options

- **Offline só para leitura e ajustes de estoque** (como na versão Apps Script): descartado; tornaria o Modo Mercado inútil com o PC desligado.
- **Ordem de chegada no PC como critério de "última ação"**: descartado; um celular que ficou dias sem sinal sobrescreveria ações mais recentes de outro **Morador**.
