# Checklist pós-deploy (v5.1.1)

Não marque um teste como aprovado sem executá-lo no app aberto pelo endereço da Tailscale (`https://…ts.net`) e no dispositivo indicado.

## 1. Automatizado no computador da Casa

1. `npm test` → tudo verde (domínio no mock e no servidor real, servidor HTTP, lógica do frontend).
2. Com o servidor parado: `npm run casa -- migrateToLatestVersion` → `ok: true`, `avisos: []`; `npm run casa -- healthCheck` → `ok: true`, `contagens.orfaos = 0`.
3. Com o servidor parado: `npm run casa -- runRegressionTests` → `failed: 0` (93 casos, bancos temporários; tokens e cotas reais são preservados).
4. Na cópia de testes: `CASA_DATA_DIR=./data-dev npm run casa -- setEnvironmentDev` → o selo **DEV** aparece no topo. Na real, sem selo.
5. Depois da migração, as tabelas `PRODUCT_STATS`, `MONTHLY_STATS`, `CATEGORY_STATS` e `MARKET_STATS` existem; após abrir o app, têm linhas (se houver compras). *Diagnóstico* mostra "estatísticas: atualizadas hoje".
6. *Configurações › Recursos*: desligar "Comparar mercados" → o botão some da Lista na hora; religar.

## 2. Estoque e desempenho percebido (celular)

- Toque `+` uma vez: o número muda imediatamente; após ~0,5 s o indicador amarelo some.
- Toque `+` cinco vezes rápido: a tela mostra +5 na hora; com `CASA_LOG=1 npm start`, o terminal mostra **uma** chamada `adjustStock`.
- Alterne `+`/`−` rápido terminando no valor inicial: nenhuma execução.
- Modo avião + `+`: o valor volta ao anterior com aviso.
- Configurações › Diagnóstico: registre P50/P95 de `adjustStock`, `saveMarket`, `saveSettings`, `healthCheck` (meta backend simples: P50 < 1 s, P95 < 2,5 s).

## 2.1 Unidade de estoque (v4.4)

- Cadastrar *Ovos* como **Por quantidade interna**: embalagem `bandeja`, unidade `ovo`, 30 por bandeja; atual 28, mínimo 6, ideal 30. O card mostra **28 ovos · ≈ 0,93 bandeja**; `+` vai a 29.
- Baixar para 5 ovos: a lista sugere **1 bandeja (30 ovos)**.
- Cadastrar *Maçã* como **Compro por kg, controlo por unidade** (≈ 6 por kg). Na compra rápida, 2,3 kg sugere ≈ 14; corrigir para 13 → o estoque sobe 13; em `COMPRAS`, `quantidade = 2,3` e `quantidade_estoque = 13`.
- Cadastrar *Carne* como **Por peso/volume** (kg): os botões mudam ± 0,1 kg e o mercado aceita 1,25 kg.
- Produto antigo (sem tipo): comportamento idêntico ao anterior.

## 2.2 Locais da casa (v4.5)

- Preencher **Local** em alguns produtos (ex.: Leite → Geladeira; Arroz → Despensa).
- *Estoque › Locais*: cada local aparece com o total de itens e os selos de "abaixo/perto do mínimo".
- Abrir *Geladeira*: **Acabando aqui** lista só itens da geladeira; nenhum item da despensa aparece. `+` no leite muda o número na hora.
- Buscar "leite" dentro do local filtra; voltar (←) retorna à grade; *Produtos* volta à lista normal.
- Conferir no celular (360 px) e no desktop: sem rolagem horizontal.

## 2.3 Revisão de importação 2.0 (v4.6)

- Registrar no modo mercado *Arroz 1* e *Café 2*. Depois, ler um cupom com *Arroz 1, Café 3, Leite 2, Sacola*.
- Escolher **Sim, vincular a uma compra existente** e a compra acima. Os selos devem ser: Arroz **✓ Já registrado · Estoque +0**, Café **△ Diferença · +1**, Leite **+ Novo · +2**.
- Na sacola, escolher **Ignorar este item** → selo **— Ignorado**.
- *O que vai acontecer* lista Café +1 e Leite +2; o botão diz "Confirmar e aplicar (2 produtos no estoque)".
- Mudar o arroz para **Adicionar toda a quantidade do cupom** → selo **⚠ Soma de novo**; ao confirmar, aparece "Somar de novo?". Cancelar e voltar para *Já estava registrado*.
- Confirmar: estoque de arroz igual, café +1, leite +2; a sacola não aparece em `COMPRAS` nem no histórico da importação.

## 2.4 Ajuda contextual (v4.7)

- Cadastro de produto: tocar no **?** de *Como você controla o estoque?* abre a ajuda. Os campos preenchidos e o tipo escolhido continuam iguais ao fechar.
- **?** de *Lista automática* (dentro do interruptor): abre a ajuda **sem** ligar ou desligar o interruptor.
- Na ajuda, tocar num tópico de *Veja também* e depois em **Voltar**: deve retornar ao tópico anterior.
- Revisão de cupom: o **?** em *Como tratar este item?* e em *O que vai acontecer* abre o tópico certo.
- Conflito entre aparelhos: os botões são **Manter as minhas** e **Carregar a versão atual**, mais o link *Entenda as opções*.
- No celular (360 px), a ajuda rola dentro do diálogo, sem rolagem horizontal.

## 2.5 Servidor local e Tailscale (v5.0)

- **Instalação do zero** num computador limpo: `git clone`, `npm start` → <http://127.0.0.1:8787> abre o app com as categorias padrão.
- `tailscale serve --bg 8787` → o celular, com a Tailscale ligada, abre o endereço `https://…ts.net`. Adicionar à tela inicial funciona.
- Num celular **sem** Tailscale (ou com ela desligada), o endereço não abre.
- Uma segunda pessoa convidada para a tailnet abre o app; com `CASA_LOG=1`, o terminal mostra o e-mail dela nas chamadas.
- `tailscale funnel 8787` (teste e desligue em seguida): o app recusa com "não pode ser publicado na internet".
- Reiniciar o computador e o servidor: os dados continuam lá.
- *Criar backup agora* → arquivo novo em `data/backups/`; ele não contém os tokens das Fontes gratuitas.
- Câmera ao vivo funciona pelo endereço `https://…ts.net`.

## 2.6 Executável e acesso pelo celular (v5.1)

- **Windows:** baixe `casa-win-x64.exe`, abra com dois cliques (*Mais informações › Executar assim mesmo*). A janela mostra a versão e a pasta de dados, e o navegador abre o app.
- **macOS:** `casa-darwin-arm64` (ou `-x64`), botão direito › *Abrir*. O app abre numa janela do Terminal e no navegador.
- Abrir o executável **de novo** com o app já aberto: só reabre o navegador (não sobe outra cópia).
- **Configurações › Acesso pelo celular**, sem a Tailscale instalada: aparece "Instale a Tailscale". Depois de instalar e entrar: *Já instalei* → "Ativar acesso pelo celular" → endereço `https://…ts.net` e QR code.
- O endereço abre no celular com a Tailscale ligada; com ela desligada, não abre.
- **Iniciar com o computador** ligado → reiniciar o computador → o app responde em <http://127.0.0.1:8787> sem abrir nada à mão.
- Pela Tailscale (no celular), Configurações **não** mostra a seção Acesso pelo celular.
- Com uma IA: num `git clone` limpo, peça ao assistente para seguir o `INSTALAR-COM-IA.md`; confira se ele recomenda o executável e se não pede senhas.

## 3. Modo mercado

- Iniciar compra → **Cancelar compra** → **Confirmar**: volta para a Lista, sem loading preso; sessão `CANCELADA` no banco; lista e estoque iguais.
- Entrar no modo mercado sem iniciar e cancelar: nenhuma chamada ao servidor (`CASA_LOG=1`).
- Finalizar compra: estoque, lista e histórico atualizam sem recarregar o app.

## 4. Redefinições

- **Redefinir predefinições**: configurações voltam ao padrão; produtos, mercados e histórico preservados.
- **Redefinir tudo**: botão só habilita com `REDEFINIR`; depois, categorias idênticas às anteriores, demais abas vazias, `APP_VERSION`/`SCHEMA_VERSION` preservados.

## 5. Câmera e barcode

- Abrir o app: o navegador **não** pede câmera.
- Escanear produto: se a câmera ao vivo não for permitida no iframe, a mensagem é "Câmera ao vivo não está disponível neste contexto" (nunca "negada").
- **Tirar foto do código** (EAN-13, EAN-8, UPC) → produto conhecido abre ações rápidas.
- Código desconhecido → *Cadastrar produto* com o código preenchido.
- Código de produto brasileiro sem dados no Open Food Facts, com token do Cosmos salvo → aparece "Encontrado em Cosmos (Bluesoft)" e o contador em *Configurações › Fontes gratuitas* sobe 1.
- Fechar o scanner/navegar: o indicador de câmera do sistema apaga.

## 6. OCR

- Cupom claro, escuro e inclinado (use Girar); valores com vírgula.
- Cancelar durante a leitura; *Refazer OCR* com "Imagem original".
- *OCR do Google Drive* no mesmo cupom → revisão abre com origem "OCR do Google Drive"; no Drive não sobra arquivo `casa-estoque-ocr-temporario` (confira também a lixeira).
- Com a IA ativada: *Ler com IA* → revisão com origem "IA Gemini"; com a IA desligada, o botão não aparece.
- Revisão: forte (≥ 93%) pré-selecionado, sugestão (80–92%) com botão *Associar*, sem associação (< 80%).
- O estoque só muda após **Confirmar importação**; na 2ª importação do mesmo cupom os itens vêm como "alias aprendido".

## 7. NFC-e

- QR de NFC-e do seu estado: se o portal responder, a revisão abre com os itens.
- QR comum: mensagem "não representa uma NFC-e".
- Portal com CAPTCHA/indisponível: opções Abrir nota no navegador e colar/Colar texto/Fotografar/Escolher foto/Inserir manualmente, sem tentativa de contorno.
- **MG**: *Abrir nota no navegador e colar* → na página da SEFAZ, *Selecionar tudo → Copiar* → voltar → colar → *Ler itens* → revisão com os itens e "Código 789…"; ao confirmar, o toast informa códigos aprendidos e, na próxima leitura desse código de barras, o produto é encontrado localmente.

## 8. Layout

- Celular (≤ 420 px) e desktop (≥ 760 px): sem rolagem horizontal; navegação inferior no celular e lateral no desktop.

## 9. Associar cupom a compra já registrada

- Faça uma compra pelo modo mercado (ex.: 2 itens) e, depois, leia o QR/cupom dessa compra (com 1 item a mais). A revisão deve sugerir a compra (*Sim: data · mercado …*), os 2 itens como *Já registrado — não somar* e o item novo como *Somar tudo*. Ao confirmar, só o item novo entra no estoque, e o histórico mostra a mesma compra com 3 itens.
- Leia a mesma NFC-e de novo: aviso "Esta NFC-e já foi importada…" e nada é somado. Escolher *Não — compra nova* pede confirmação antes de duplicar.

## 10. Inteligência de preço e orçamento

- Produto com ≥ 4 compras nos últimos 6 meses: *Detalhes de preço* mostra o card com mediana 6 m e faixa (BAIXO/NORMAL/ALTO); com menos, "Histórico insuficiente".
- Preço por mercado mostra o número de observações; com amostra pequena, o app não aponta "mais barato".
- *Configurações › Orçamento por categoria*: definir um valor → a Home mostra a barra; ≥ 80% amarela, ≥ 100% vermelha.
- Hero da Home mostra "Projeção do mês"; com menos de 2 meses de histórico, aparece "projeção simples".
- Compra muito acima do habitual: o resumo mostra o ticket mediano e a variação, sem bloquear nada.
- Lista › *Comparar mercados para esta lista*: cada mercado mostra "baseada em N de M produtos"; o ranking só aparece com ≥ 3 produtos com preço em todos os mercados.

## 11. Consumo, lista 2.0 e Home inteligente

- Produto com 2+ compras espaçadas: detalhes mostram consumo/dia, cobertura, próxima compra e, se houver risco, "Comprar N". O estoque mostra "~N dias".
- Item manual que fica com estoque baixo: na lista aparecem os dois motivos ("Adicionado por você" + "Estoque baixo"); a quantidade nunca diminui.
- Com *Previsões* ligado e data da próxima compra definida, produtos que vão faltar antes entram com o motivo "Pode acabar antes da próxima compra".
- Home › *Precisa de atenção*: no máximo 5 avisos; sem nada urgente, aparece "Nada urgente hoje".

## 12. Casa: consumo, descarte, local e cestas

- Abrir um produto: *Consumir 1* e *Acabou* baixam o estoque; em `MOVIMENTACOES`, `natureza = CONSUMO`.
- *Descartar* 2 com motivo "Estragou": estoque cai 2; `DESCARTES` ganha a linha com valor estimado; Histórico mostra "Desperdício".
- Definir *Local* = Freezer em alguns produtos → no Estoque › filtros, "Freezer" lista só eles.
- Lista › *Cestas* › *Nova cesta* (ex.: Churrasco) → *Adicionar à lista*: itens que você já tem em quantidade suficiente são pulados; os demais aparecem com a etiqueta "Da cesta".

## 13. Desfazer, importações e aprendizado

- Tocar `+` num produto → toast "DESFAZER" → tocar: o estoque volta e a movimentação aparece como CORRECAO.
- Remover item da lista → "DESFAZER" → o item volta (sem duplicar).
- Importar o mesmo cupom do mesmo mercado duas vezes: na 2ª, os itens associados vêm como "aprendido neste mercado" (100%).
- Cupom grande: "Revisar apenas pendências" esconde os itens de alta confiança.
- Histórico › Importações: abrir uma importação mostra itens, ações, associações e o texto original.

## 14. Local-first

- Abrir o app, fechar e abrir de novo: a tela aparece na hora com "Dados salvos há … · atualizando…" e o aviso some após sincronizar.
- Alterar um estoque em outro aparelho e reabrir neste: o valor atualizado aparece após a sincronização.
- Modo avião e abrir o app: aparece "Sem conexão com o servidor: mostrando os dados salvos neste aparelho".
- *Diagnóstico*: "Abrir com dados locais (IndexedDB)" com P95 < 800 ms.
- Modo avião → tocar `+` em um produto: aparece "Sem conexão: ajuste guardado…" e a faixa "1 ajuste(s) aguardando conexão". Voltar a conexão: a faixa some e o valor na planilha aumenta **uma** vez.
- Dois aparelhos: abrir o mesmo produto nos dois, salvar no primeiro e depois no segundo → o segundo pergunta "Alterado em outro aparelho".
