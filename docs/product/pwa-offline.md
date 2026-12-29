# Usar o app no celular sem o PC ligado (PWA + offline)

## Problem

O app roda no PC da Casa, e o celular só funciona enquanto alcança esse PC pela Tailscale. O lugar onde o app mais importa, o mercado, é justamente onde o PC não está: se ele estiver desligado, ou se o celular estiver sem sinal, hoje não dá para abrir a lista, marcar o carrinho nem finalizar a compra. A única coisa que funciona sem o PC são os ajustes de estoque (+, − e Zerou), que ficam numa fila no celular e são enviados depois.

Também não há como instalar o app na tela inicial: ele abre como uma aba do navegador, que no iPhone pode ter os dados apagados após 7 dias sem uso.

## Who it's for

Os Moradores de uma Casa (casal ou família pequena, cada um com o próprio celular) que fazem a compra do mês e compras rápidas no mercado, e que não deixam o PC ligado o tempo todo. São usuários leigos: instalam o app seguindo passos na tela, sem terminal.

## Success criteria

1. Uma ida ao mercado completa com o PC desligado (abrir o app, marcar os itens da lista, finalizar a compra) chega ao PC, quando ele volta, sem perder nem duplicar nenhuma ação.
2. O app instalado abre em até 3 segundos sem servidor, mostrando os últimos dados que o celular conhece.
3. Em 4 semanas de uso real, nenhuma ação da fila é descartada sem que algum Morador veja e decida o que fazer com ela.

## Scope

### In

- **Instalar o app** na tela inicial (ícone próprio, tela cheia), no iPhone e no Android, com um cartão guiado na Início enquanto o celular não tiver o app instalado.
- **Abrir sem o PC e sem internet**, com os últimos dados conhecidos, incluindo fontes, ícones e o leitor de código de barras.
- **Indicar o estado da conexão** com o PC ("sem contato com o PC desde há X horas") e quantas ações aguardam envio.
- **Funcionar offline:** ajustes de estoque, consumir, descartar e marcar que acabou; lista de compras (adicionar, mudar quantidade, remover, marcar); Modo mercado completo (iniciar, marcar itens com preço, finalizar); compra rápida.
- **Item avulso** no mercado offline: nome, quantidade e preço de um produto não cadastrado entram no total da compra, mas não no estoque. Quando o PC volta, o app pede para associar a um produto existente, cadastrar ou ignorar.
- **Juntar as ações quando o PC volta**, pelas regras do ADR 0003:
  - ajustes de estoque se somam;
  - compras só acrescentam;
  - na lista vence a ação com o horário mais recente do celular;
  - comprar um produto arquivado o reativa, com aviso.
- **Pendências para revisar:** ação recusada pelo PC ao juntar fica numa lista com o motivo, até alguém tentar de novo, ajustar ou descartar.
- **Atualização automática** do app instalado: na próxima abertura com o PC ao alcance, envia a fila, troca para a versão nova e avisa "Atualizado para a 5.x".

### Out

- Editar o cadastro de um produto, mercado ou categoria offline (exige o PC, ADR 0003).
- Importar cupom (OCR e NFC-e) offline.
- Mudar configurações offline (orçamento, recursos, acesso pelo celular).
- Os celulares conversarem entre si sem o PC: com o PC desligado, cada celular só vê o que ele mesmo fez até o PC voltar (aceito para esta versão).
- Servidor sempre ligado (mini PC, Docker) e QR code de acesso sem internet.
- App nativo ou loja de aplicativos (ADR 0002).

## Acceptance criteria

- **Dado** o app instalado e o PC desligado, **quando** abro o app, **então** vejo a Início, o Estoque e a Lista com os últimos dados conhecidos e o aviso de há quanto tempo não há contato com o PC.
- **Dado** o PC desligado, **quando** inicio uma compra no Modo mercado, marco itens com preço e finalizo, **então** a compra aparece no histórico do celular como "aguardando envio", e o estoque do celular já reflete os itens comprados.
- **Dado** uma compra finalizada offline, **quando** o PC volta e o celular sincroniza, **então** a compra, os preços, o estoque e as movimentações aparecem no PC uma única vez, mesmo que o envio seja interrompido e repetido.
- **Dado** dois celulares offline em que um consome 2 ovos e o outro compra 12, **quando** os dois sincronizam, **então** o estoque final é o anterior −2 +12, em qualquer ordem de chegada.
- **Dado** dois celulares offline em que um remove o leite da lista às 10h e o outro muda a quantidade do leite às 11h (pelo relógio de cada celular), **quando** os dois sincronizam, **então** a lista fica com a ação das 11h.
- **Dado** um produto arquivado num celular enquanto outro o compra offline, **quando** os dois sincronizam, **então** a compra é registrada, o produto volta a ficar ativo e o app avisa.
- **Dado** um item avulso numa compra offline, **quando** o PC volta, **então** o app pede para associá-lo, cadastrá-lo ou ignorá-lo, e só depois disso o estoque muda.
- **Dado** uma ação recusada pelo PC ao sincronizar, **quando** isso acontece, **então** ela aparece em "Pendências para revisar" com o motivo e não some até alguém decidir.
- **Dado** um celular sem internet no mercado, **quando** escaneio o código de barras de um produto cadastrado, **então** o app encontra o produto.
- **Dado** o app aberto no navegador do celular sem estar instalado, **quando** abro a Início, **então** vejo o cartão com os passos de instalação do meu aparelho e o aviso de que o offline só funciona com o app instalado.
- **Dado** uma versão nova no PC e ações na fila do celular, **quando** o celular abre com o PC ao alcance, **então** a fila é enviada antes da troca de versão, nada se perde, e o app avisa que foi atualizado.
- **Dado** o PC desligado, **quando** tento editar o cadastro de um produto ou importar um cupom, **então** o app explica que isso exige o PC ligado, sem perder o que eu já tinha digitado.

## Constraints & dependencies

- O app só é servido em HTTPS pela Tailscale (`tailscale serve`), requisito do navegador para instalar e funcionar offline (ADR 0001 e ADR 0002).
- A primeira abertura de cada celular precisa ter o PC ao alcance, para baixar o app e os dados.
- Sem serviço pago nem infraestrutura central: tudo roda no PC da Casa e nos celulares.
- Sem dependência de runtime nova no servidor; o que o celular guarda (fontes, ícones, leitor) é servido pelo próprio PC.
- O comportamento atual da fila de ajustes de estoque (cada ação com identificador único, nunca aplicada duas vezes) é a base e não pode regredir.
- O iPhone guarda dados de sites não instalados por pouco tempo; o offline só é garantido com o app instalado.
- O consumo e as previsões continuam sendo "consumo aparente", calculados a partir das compras.

## Open questions

| Question | Owner | Status |
|---|---|---|
| A partir de que diferença o relógio de um celular é considerado errado, e como o PC o corrige ao comparar horários da lista? | Responsável técnico | Decidida: o celular corrige o horário pela diferença para o PC a cada sincronização e avisa acima de 5 min (#31) |
| Na lista, "vence a ação mais recente" vale por item inteiro ou por campo (quantidade × prioridade)? | Responsável técnico | Decidida: por item inteiro (#31) |
| O orçamento de uma compra iniciada offline usa o saldo do mês que o celular conhece; o aviso de orçamento estourado deve considerar compras de outros celulares ainda não sincronizadas? | Dono do produto | Decidida: usa o saldo conhecido pelo celular e avisa que pode não incluir outros celulares (#32) |
| Quem acompanha as 4 semanas de uso real do critério de sucesso (3) e onde isso é registrado? | Dono do produto | Aberta |
| A entrega sai em duas versões (instalar e abrir offline primeiro; ações offline completas depois) ou numa só? | Dono do produto | Decidida: 5.2 (#28, #30) e 5.3 (#29, #31, #32, #33) |
