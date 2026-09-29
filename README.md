# Casa — Estoque e Compras

Web App mobile-first para estoque doméstico, lista inteligente e registro de compras. O Google Sheets funciona como banco de dados e o Google Apps Script serve o backend e o frontend.

## Arquitetura

O projeto é deliberadamente modular. `code.gs` e `index.html` são somente pontos de composição; regras de negócio, acesso a dados, estilos e comportamento da interface ficam separados.

| Arquivo | Responsabilidade |
|---|---|
| `Config.gs` | Constantes, schemas e fonte única das configurações padrão |
| `Repository.gs` | Leitura, escrita, snapshots e limpeza tabular em batch |
| `Setup.gs` | Setup idempotente, migração, seed e health check |
| `Products.gs` | Produtos, estoque, categorias e mercados |
| `StockFast.gs` | Ajuste de estoque de baixa latência e sincronização pontual da lista |
| `ShoppingList.gs` | Lista manual, estoque baixo, recorrência e previsão |
| `Purchases.gs` | Sessões, cancelamento e finalização de compra |
| `Analytics.gs` | Payload inicial, indicadores e históricos |
| `Imports.gs` | Barcode, aliases, rascunhos e confirmação de importações |
| `Backup.gs` | Backup manual e trigger semanal opcional |
| `Reset.gs` | Reset de preferências, reset total, rollback e auditoria opcional |
| `Tests.gs` | Regressões isoladas em planilhas temporárias |
| `Utils.gs` | Lock, validação, IDs, datas e conversões |
| `code.gs` | API pública chamada por `google.script.run` |
| `Index.html` | Shell que inclui os parciais do frontend |
| `App.html` | Estrutura das telas e diálogos |
| `Camera.html` | Câmera, scanner, OCR e revisão de importação |
| `Styles.html` | Design system responsivo |
| `Scripts_Core.html` | Estado, API cliente e utilitários |
| `Scripts_Render.html` | Renderização das telas |
| `Scripts_Actions.html` | Eventos e fluxos de interação |
| `Scripts_System.html` | Confirmações fortes, backup e reconstrução após resets |
| `Scripts_Scanner.html` | BarcodeDetector, fallback ZXing e NFC-e |
| `Scripts_Ocr.html` | Tesseract, parser PT-BR, matching e revisão |
| `Scripts_Init.html` | Inicialização do app |

Não concentre novas funcionalidades em `code.gs` ou `Index.html`. Crie ou amplie o arquivo do domínio correspondente.

## Abas e campos

`setupApp()` cria ou migra, sem duplicar dados, as seguintes abas:

- `PRODUTOS`: `produto_id`, nome, categoria, estoques, flags, preços, recorrência, observação e auditoria.
- `CATEGORIAS`: ID, nome, ícone, ordem e status.
- `LISTA_COMPRAS`: ID, produto, quantidade, origem, status, data, prioridade e observação.
- `COMPRAS`: uma linha por item comprado, vinculada à sessão.
- `SESSOES_COMPRA`: uma linha por ida ao mercado.
- `MOVIMENTACOES`: trilha de alterações de estoque.
- `MERCADOS`: cadastro arquivável de mercados.
- `CONFIG`: orçamento, automações, próxima compra, preços e modo demo.
- `ALIASES_PRODUTOS`: associações aprendidas durante a revisão de cupons.
- `IMPORTACOES`: auditoria de barcode, OCR e QR NFC-e.

IDs são estáveis e gerados com UUID. Números de linha nunca são usados como identificador lógico.

## Regras principais

- Um produto ativo com `lista_auto = TRUE` entra na lista quando `estoque_atual <= estoque_minimo`.
- A quantidade sugerida é `max(1, estoque_ideal - estoque_atual)`.
- Uma inclusão manual prevalece sobre automações e não é removida quando o estoque sobe.
- Produtos recorrentes são sugeridos depois do intervalo configurado.
- Previsões ficam desligadas por padrão e só são calculadas com pelo menos três compras.
- Produtos, categorias e mercados com histórico são arquivados, nunca excluídos pela interface.
- Operações de mutação usam `LockService`; a finalização valida tudo antes de gravar e tenta restaurar os snapshots se alguma escrita falhar.

## Instalação manual

1. Crie uma planilha Google Sheets vazia.
2. Abra **Extensões → Apps Script**.
3. Crie os arquivos `.gs` e `.html` com os mesmos nomes deste diretório e cole o conteúdo correspondente. No editor do Apps Script, o nome aparece sem a extensão.
4. Em **Configurações do projeto**, habilite a exibição do arquivo de manifesto e substitua-o por `appsscript.json`.
5. Em instalação nova, execute `setupApp()`. Em projeto existente, execute `migrateToLatestVersion()`.
6. Revise as permissões solicitadas e autorize o acesso à planilha.
7. Opcionalmente, execute `seedDemoData()` somente em uma planilha sem produtos.
8. Execute `healthCheck()` e confirme que `ok` é `true`.

## Publicação

1. Clique em **Implantar → Nova implantação**.
2. Selecione **Aplicativo da Web**.
3. Configure **Executar como: eu**.
4. Escolha quem terá acesso. Para uso doméstico restrito, prefira usuários autenticados da conta ou do domínio; não publique anonimamente se a planilha contiver dados pessoais.
5. Implante, autorize e abra a URL gerada.

Depois de mudar o código, use **Implantar → Gerenciar implantações → Editar**, selecione **Nova versão** e confirme. Apenas salvar o projeto não atualiza uma implantação versionada.

## Adicionar à tela inicial

- Android/Chrome: abra a URL, menu ⋮, **Adicionar à tela inicial**.
- iPhone/Safari: abra a URL, toque em Compartilhar, **Adicionar à Tela de Início**.

## Operação e manutenção

- `setupApp()`: cria e migra abas, cabeçalhos, formatos e configurações; pode ser executada repetidamente.
- `seedDemoData()`: adiciona produtos e mercados de teste somente se não houver produtos.
- `clearDemoData()`: remove apenas registros marcados como demonstração e somente quando `MODO_DEMO = TRUE`.
- `healthCheck()`: verifica schemas, IDs duplicados e referências quebradas.
- `migrateToLatestVersion()`: acrescenta campos de barcode, timestamps, aliases, importações e `APP_VERSION`, preservando linhas existentes.
- `createBackup()`: cria uma cópia no Drive. `createWeeklyBackupTrigger()` instala o agendamento somente quando chamado manualmente.
- `runRegressionTests()`: cria uma planilha temporária, executa os testes críticos e envia a planilha temporária para a lixeira ao final.
- `runHotfixRegressionTests()`: executa os 25 casos de cancelamento e resets em outra planilha temporária isolada.
- `resetPreferencesToDefaults()`: restaura somente `CONFIG`; produtos, categorias, mercados e históricos permanecem intactos.
- `resetAllDataPreserveCategories({confirmationText:'REDEFINIR'})`: limpa os dados do aplicativo, mantém cabeçalhos e preserva exatamente as categorias atuais.

O ajuste de estoque usa optimistic UI e uma resposta mínima; ele não chama `getAppData()` nem recompõe o aplicativo inteiro. Categorias, configurações e mercados usam cache curto invalidado após escrita. Estoque, lista, compras e movimentações nunca usam cache como fonte oficial.

## Barcode, OCR e NFC-e

- Scanner: `BarcodeDetector` nativo quando disponível; ZXing Browser 0.2.1 é carregado somente como fallback.
- OCR: Tesseract.js 5 é carregado somente quando o usuário escolhe uma imagem; reconhecimento ocorre em Web Worker no navegador.
- Nenhuma API paga, conta de billing ou processamento OCR externo é usado.
- OCR e NFC-e sempre passam pela tela de revisão antes de alterar estoque.
- NFC-e tenta extrair URL e chave do próprio QR. Não contorna CAPTCHA, autenticação ou bloqueios; quando não há dados estruturados gratuitos, oferece fotografia do cupom ou entrada manual.

## Troubleshooting

- **“Projeto precisa estar vinculado a uma planilha”**: crie o script por **Extensões → Apps Script** a partir da planilha.
- **Aba ou coluna ausente**: execute `setupApp()` e depois `healthCheck()`.
- **Mudança não aparece no Web App**: crie uma nova versão da implantação.
- **Erro de autorização**: execute `setupApp()` no editor para refazer o fluxo de consentimento.
- **Item automático reaparece**: aumente o estoque, desative `lista_auto` no produto ou desative `LISTA_AUTOMATICA` nas configurações.
- **Previsão não aparece**: ative `PREVISAO_ATIVA` e confirme que o produto possui pelo menos três compras.
- **Câmera negada ou indisponível**: use **Escolher imagem** no scanner.
- **OCR demora na primeira utilização**: o modelo em português é baixado sob demanda; as utilizações seguintes reutilizam o worker durante a sessão.

## Checklist de aceite

- Não há implementação monolítica em `code.gs` + `index.html`.
- Todos os arquivos listados em Arquitetura são necessários e possuem responsabilidade definida.
- `setupApp()` e `healthCheck()` executam sem erro.
- Ajustes de estoque registram movimentações.
- Finalizar compra atualiza estoque, compras, sessão, preços e lista.
- Layout funciona em celular e desktop, com navegação inferior no mobile.
- Não há chamadas ao backend a cada tecla no modo mercado.
