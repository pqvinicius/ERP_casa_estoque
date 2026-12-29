# Segurança

## Como reportar uma vulnerabilidade

**Não abra issue pública** para falhas de segurança. Use **Security › Report a vulnerability** neste repositório (relato privado do GitHub). Descreva o impacto, os passos para reproduzir e a versão (`APP_VERSION`, visível em *Configurações › Diagnóstico*). A resposta é feita no melhor esforço: é um projeto pessoal, mantido sem equipe.

## Modelo de ameaça (o que você precisa saber ao hospedar)

Cada **Casa** roda a própria cópia no próprio computador. Não existe servidor central nem coleta de dados pelo projeto.

| Tema | Como funciona | Seu cuidado |
|---|---|---|
| Quem acessa | O servidor escuta só em `127.0.0.1`. Os celulares chegam pelo `tailscale serve`, que autentica cada pessoa da sua tailnet e informa quem é (`Tailscale-User-Login`). Sem esses cabeçalhos, o acesso é do próprio computador. | Não exponha a porta na rede (não troque `CASA_HOST` para `0.0.0.0`). Convide para a tailnet só quem é da Casa. |
| Internet pública | Requisições do **Tailscale Funnel** são recusadas. | Nunca use `tailscale funnel` com este app. |
| Sites maliciosos (CSRF) | A API exige o cabeçalho `X-Casa-Request` (que força uma verificação do navegador que o servidor nunca libera) e, havendo `Origin`, a mesma origem do app. | — |
| Outros programas no computador | Qualquer processo local consegue chamar `127.0.0.1:8787` como "Este computador". | Rode o servidor num computador em que você confia. |
| Tokens (Cosmos, Gemini) | Ficam em `data/segredos.sqlite`, separado do banco e **fora dos backups**; nunca vão para o celular. | Proteja a pasta `data/`. Revogue o token no serviço se perder o computador. |
| Leitura por IA (Gemini) | Desligada por padrão; só envia a foto/texto quando você toca em *Ler com IA*. | No plano gratuito, o Google pode usar o conteúdo enviado para melhorar seus produtos. |
| Consultas externas | NFC-e (portal da SEFAZ), Open Food Facts, Cosmos e UPCitemdb recebem apenas o código consultado, a partir do seu computador. | Nenhuma imagem é armazenada. |
| Dados no aparelho | Cópia local no IndexedDB do navegador para abrir rápido e para a fila offline. | Em aparelho compartilhado, limpe os dados do site ao sair. |
| Dados no computador | `data/casa.sqlite` e os backups não são criptografados pelo app. | Use a criptografia de disco do sistema (BitLocker, FileVault, LUKS). |

## Versões suportadas

Só a versão mais recente do branch `main` recebe correções. A versão Apps Script (tag `v4.8-appscript`) não recebe mais atualizações.
