# Segurança

## Como reportar uma vulnerabilidade

**Não abra issue pública** para falhas de segurança. Use **Security › Report a vulnerability** neste repositório (relato privado do GitHub). Descreva o impacto, os passos para reproduzir e a versão (`APP_VERSION`, visível em *Configurações › Diagnóstico*). A resposta é feita no melhor esforço: é um projeto pessoal, mantido sem equipe.

## Modelo de ameaça (o que você precisa saber ao hospedar)

Cada instalação é **sua**: a planilha, o script e os dados ficam na sua conta Google. Não existe servidor central nem coleta de dados pelo projeto.

| Tema | Como funciona | Seu cuidado |
|---|---|---|
| Quem abre o app | Definido pelo Google na implantação. Padrão do repositório: **somente a sua conta** (`MYSELF`). Modo família: cada pessoa entra com a própria conta e só acessa se a planilha foi compartilhada com ela. | **Nunca** publique com *Executar como: eu* + *Qualquer pessoa*: quem tiver a URL lê e altera seus dados. |
| Modo família | O script roda com as permissões de quem acessa; o compartilhamento da planilha é o controle de acesso. | Compartilhe só com quem deve editar. Editores da planilha também podem abrir o projeto de script. |
| Tokens (Cosmos, Gemini) | Guardados em *Propriedades do script*, nunca na planilha nem enviados ao navegador. | Qualquer **editor** do projeto de script consegue vê-los. Revogue o token se remover alguém. |
| Leitura por IA (Gemini) | Desligada por padrão; só envia a foto/texto quando você toca em *Ler com IA*. | No plano gratuito, o Google pode usar o conteúdo enviado para melhorar seus produtos. |
| Consultas externas | NFC-e (portal da SEFAZ), Open Food Facts, Cosmos e UPCitemdb recebem apenas o código consultado. | Nenhuma imagem é armazenada. |
| Dados no aparelho | Cópia local no IndexedDB do navegador para abrir rápido e para a fila offline. | Em aparelho compartilhado, limpe os dados do site ao sair. |

## Versões suportadas

Só a versão mais recente do branch `main` recebe correções.
