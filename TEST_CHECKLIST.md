# Checklist pós-deploy

Não marque um teste como aprovado sem executá-lo no Web App publicado em HTTPS e no dispositivo indicado.

## Regressão automatizada no Apps Script

Execute `runRegressionTests()` pelo editor. A função cria uma planilha temporária isolada, executa 20 casos de mercado/configuração/estoque/importação, registra duração em `console.log` e retorna:

```javascript
{
  duration_ms,
  passed,
  failed,
  results: [{ teste, status, duracao_ms, erro }]
}
```

Confirme adicionalmente, em dois celulares ou duas sessões, dois ajustes simultâneos no mesmo produto. O teste automatizado valida serialização, mas não produz duas requisições realmente paralelas.

Execute também `runHotfixRegressionTests()`. Ela cria outra planilha temporária e cobre os 25 casos de cancelamento, reset de preferências, reset total, cache, sessão aberta e bootstrap mínimo.

## Hotfix de cancelamento e reset

- Com sessão aberta, clique duas vezes em **Cancelar compra**: deve existir uma única interação efetiva, sem loading infinito.
- Simule falha de rede/backend: a tela deve permanecer no modo mercado, o botão deve ser reabilitado e o erro real exibido.
- Entre no modo mercado sem iniciar sessão e cancele: nenhuma chamada de cancelamento deve aparecer nas execuções do Apps Script.
- Confirme que cancelar mantém estoque e itens pendentes exatamente iguais.
- Redefina predefinições e confirme que produtos, mercados, compras e histórico continuam presentes.
- No reset total, confirme que o botão final só habilita com `REDEFINIR` exatamente.
- Force uma falha de backup: o reset não deve prosseguir e o diálogo de escolha deve permanecer aberto.
- Execute reset com uma sessão aberta: o app deve voltar à Home sem sessão fantasma.
- Depois do reset total, confirme filtros vazios, carrinho vazio e funcionamento imediato sem refresh manual.
- Confirme que as categorias antes/depois são idênticas e que `APP_VERSION` permanece na versão atual.

## Optimistic UI

- Toque `+` cinco vezes rapidamente: a tela deve refletir os cinco toques imediatamente e o backend deve receber o delta consolidado.
- Alterne `+` e `−`: o saldo visual e persistido deve coincidir.
- Provoque erro temporário de backend: a quantidade deve voltar ao último valor confirmado e exibir o erro.
- Confirme no log, com `DEBUG_PERFORMANCE = true`, os tempos de `adjustStock` e `syncListItem`.

## Barcode

- EAN-13 válido e cadastrado.
- EAN-8 e UPC válido.
- Barcode desconhecido preenchendo o cadastro.
- Cancelar um barcode desconhecido pelo botão, pelo X e pela tecla Esc; o registro deve ficar `CANCELADO`.
- Concluir o cadastro de barcode desconhecido; o registro deve ficar `IMPORTADO`.
- QR Code.
- Permissão de câmera negada.
- Nenhuma câmera ou câmera ocupada.
- Seleção de foto.
- Fechar, navegar e concluir leitura verificando que o indicador da câmera apaga.

## OCR

- Cupom legível.
- Cupom inclinado.
- Foto escura.
- Valores com vírgula decimal.
- Item sem quantidade.
- Texto desconhecido.
- Associação por alias em uma segunda importação.
- Cancelamento durante OCR.
- Cancelamento da revisão pelo botão, pelo X e pela tecla Esc.
- Abrir “Cadastrar novo produto”, cancelar e confirmar que a revisão reaparece com mercado e edições preservados.
- Captura pela câmera e seleção independente pela galeria.
- Confirmação de que o estoque só muda após **Confirmar importação**.

## NFC-e

- QR com URL e chave de 44 dígitos.
- QR que não representa NFC-e.
- Página externa inacessível.
- Página protegida por CAPTCHA, confirmando que não há tentativa de contorno.
- Fallback para fotografia e entrada manual.

## Resultado neste workspace

As validações estáticas passaram. Os testes que dependem de Google Sheets, autorização, câmera, browser ou Web Worker permanecem pendentes porque este workspace não executa o runtime do Google Apps Script nem possui hardware de câmera.
