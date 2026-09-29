# Checklist pós-deploy (v3.2.1)

Não marque um teste como aprovado sem executá-lo no Web App publicado (HTTPS) e no dispositivo indicado.

## 1. Automatizado no Apps Script

1. `migrateToLatestVersion()` → `ok: true`, `avisos: []`.
2. `healthCheck()` → `ok: true`, `contagens.orfaos = 0`.
3. `runRegressionTests()` → `failed: 0` (44 casos, planilhas temporárias).

## 2. Estoque e desempenho percebido (celular)

- Toque `+` uma vez: o número muda imediatamente; após ~0,5 s o indicador amarelo some.
- Toque `+` cinco vezes rápido: a tela mostra +5 na hora; em **Execuções** do Apps Script aparece **uma** execução de `adjustStock`.
- Alterne `+`/`−` rápido terminando no valor inicial: nenhuma execução.
- Modo avião + `+`: o valor volta ao anterior com aviso.
- Configurações › Diagnóstico: registre P50/P95 de `adjustStock`, `saveMarket`, `saveSettings`, `healthCheck` (meta backend simples: P50 < 1 s, P95 < 2,5 s).

## 3. Modo mercado

- Iniciar compra → **Cancelar compra** → **Confirmar**: volta para a Lista, sem loading preso; sessão `CANCELADA` na planilha; lista e estoque iguais.
- Entrar no modo mercado sem iniciar e cancelar: nenhuma execução no Apps Script.
- Finalizar compra: estoque, lista e histórico atualizam sem recarregar o app.

## 4. Redefinições

- **Redefinir predefinições**: configurações voltam ao padrão; produtos, mercados e histórico preservados.
- **Redefinir tudo**: botão só habilita com `REDEFINIR`; depois, categorias idênticas às anteriores, demais abas vazias, `APP_VERSION`/`SCHEMA_VERSION` preservados.

## 5. Câmera e barcode

- Abrir o app: o navegador **não** pede câmera.
- Escanear produto: se a câmera ao vivo não for permitida no iframe, a mensagem é "Câmera ao vivo não está disponível neste contexto" (nunca "negada").
- **Tirar foto do código** (EAN-13, EAN-8, UPC) → produto conhecido abre ações rápidas.
- Código desconhecido → *Cadastrar produto* com o código preenchido.
- Fechar o scanner/navegar: o indicador de câmera do sistema apaga.

## 6. OCR

- Cupom claro, escuro e inclinado (use Girar); valores com vírgula.
- Cancelar durante a leitura; *Refazer OCR* com "Imagem original".
- Revisão: forte (≥ 93%) pré-selecionado, sugestão (80–92%) com botão *Associar*, sem associação (< 80%).
- O estoque só muda após **Confirmar importação**; na 2ª importação do mesmo cupom os itens vêm como "alias aprendido".

## 7. NFC-e

- QR de NFC-e do seu estado: se o portal responder, a revisão abre com os itens.
- QR comum: mensagem "não representa uma NFC-e".
- Portal com CAPTCHA/indisponível: opções Fotografar/Escolher foto/Inserir manualmente, sem tentativa de contorno.

## 8. Layout

- Celular (≤ 420 px) e desktop (≥ 760 px): sem rolagem horizontal; navegação inferior no celular e lateral no desktop.
