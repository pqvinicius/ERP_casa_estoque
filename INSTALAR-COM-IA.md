# Instalar com a ajuda de uma IA

Este arquivo é um **roteiro para um assistente de IA** (Claude Code, Codex, Gemini CLI, Cursor, Copilot…) instalar o app **Casa — Estoque e Compras** no computador de uma pessoa que talvez nunca tenha usado um terminal.

**Para a pessoa:** abra a pasta deste projeto no seu assistente de IA e diga, por exemplo:

> Leia o arquivo INSTALAR-COM-IA.md e me ajude a instalar este app no meu computador e no meu celular.

---

## Para o agente: como conduzir

Você está ajudando **alguém leigo**. Regras:

- Fale português simples, um passo por vez, e espere a pessoa confirmar antes de seguir.
- **Prefira o executável** (sem terminal). Só use Node/npm se a pessoa preferir ou se o executável não existir para o sistema dela.
- Nunca peça senhas, tokens ou códigos de verificação no chat. Logins (Tailscale, Google) a pessoa faz na tela dela.
- Não altere arquivos do projeto para instalar. Não rode comandos com `sudo` sem explicar o porquê e pedir permissão.
- Nunca use `tailscale funnel` (publica na internet; o app recusa). Use só `tailscale serve`.
- Os dados da pessoa ficam na pasta de dados do app; nunca apague essa pasta.
- Ao final, confirme que tudo funcionou com as verificações do passo 6.

## Passo 1 — Descobrir o sistema

Descubra o sistema operacional e o processador (Windows x64; macOS Apple Silicon ou Intel; Linux x64). Se puder rodar comandos, use `uname -sm` (macOS/Linux) ou `echo %PROCESSOR_ARCHITECTURE%` (Windows). Senão, pergunte à pessoa.

## Passo 2 — Instalar o app

**Caminho recomendado: executável (sem terminal)**

1. Abra a página **Releases** deste repositório no GitHub e baixe o arquivo do sistema:
   - Windows: `casa-win-x64.exe`
   - macOS Apple Silicon (M1 ou mais novo): `casa-darwin-arm64` · macOS Intel: `casa-darwin-x64`
   - Linux: `casa-linux-x64`
2. Mova o arquivo para um lugar fixo (por exemplo, `Documentos\Casa` no Windows ou `Aplicativos` no Mac). **Não deixe na pasta Downloads**: o "iniciar com o computador" depende de o arquivo não mudar de lugar.
3. Abra com dois cliques.
   - **Windows:** se aparecer "O Windows protegeu o computador", clique em *Mais informações › Executar assim mesmo*. É esperado: o arquivo não tem assinatura paga.
   - **macOS:** na primeira vez, clique com o botão direito › *Abrir* › *Abrir*. Se o macOS bloquear, vá em *Ajustes do Sistema › Privacidade e Segurança* e clique em *Abrir mesmo assim*. O app abre numa janela do Terminal: é normal, deixe-a aberta.
   - **Linux:** dê permissão de execução (`chmod +x casa-linux-x64`) e abra.
4. Uma janela mostra "Casa — Estoque e Compras" e o navegador abre o app em <http://127.0.0.1:8787>. **A janela precisa ficar aberta** enquanto o app é usado (até ativar o passo 5).

**Caminho alternativo: com Node.js (se não houver executável para o sistema)**

1. Verifique `node --version`. Precisa ser **22.18 ou mais novo**; se não for, instale a versão LTS de <https://nodejs.org>.
2. Na pasta deste projeto: `npm start`. O navegador abre o app.
3. Para iniciar junto com o computador, crie uma tarefa de inicialização do sistema que rode `npm start` nesta pasta (Agendador de Tarefas, `launchd` ou `systemd`). Explique o que vai criar antes de criar.

## Passo 3 — Tailscale no computador

1. Instale a Tailscale: <https://tailscale.com/download>.
2. A pessoa entra com a própria conta (Google, Microsoft, Apple ou e-mail). **Ela faz o login**, você só orienta.

## Passo 4 — Liberar o app para o celular (sem terminal)

1. No app, abra **Configurações** (ícone de engrenagem). No topo aparece **Acesso pelo celular**.
2. Toque em **Ativar acesso pelo celular**. Aparece um endereço como `https://nome-do-pc.algum-nome.ts.net` e um QR code.
3. Se aparecer um erro de permissão:
   - **Linux:** rode uma vez `sudo tailscale set --operator=$USER` (explique e peça permissão) e tente de novo.
   - **Windows/macOS:** confira se a Tailscale está aberta e conectada; depois toque em *Atualizar*.
4. Alternativa pelo terminal: `tailscale serve --bg 8787`.

## Passo 5 — Celular e outras pessoas da Casa

1. No celular: instale a Tailscale (App Store / Play Store) e entre com a **mesma conta**.
2. Abra o endereço do passo 4 (ou leia o QR code) e adicione à tela inicial:
   - iPhone (Safari): Compartilhar › *Adicionar à Tela de Início*;
   - Android (Chrome): ⋮ › *Adicionar à tela inicial*.
3. Outras pessoas da Casa: no painel da Tailscale (<https://login.tailscale.com/admin/users>), *Invite users*. Cada pessoa entra com a própria conta e aparece no histórico com o próprio nome.
4. Em **Configurações › Acesso pelo celular**, ligue **Iniciar com o computador** (só no executável).

## Passo 6 — Verificar

- No computador: <http://127.0.0.1:8787/healthz> mostra `{"ok":true,"app":"casa",…}`.
- No celular, com a Tailscale ligada: o endereço `https://…ts.net` abre o app.
- No celular, com a Tailscale **desligada**: o endereço **não** abre (é o esperado: o app não fica na internet).
- Em **Configurações › Diagnóstico**, *Executar*: sem erros.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| "A porta 8787 já está em uso" | Outro programa usa a porta. Feche-o, ou defina outra porta com a variável `CASA_PORT` (e use a mesma porta no `tailscale serve`). |
| O celular não abre o endereço | Tailscale ligada no celular e no computador? App aberto no computador? Em *Acesso pelo celular*, o status diz "Pronto"? |
| "Este app não pode ser publicado na internet (Tailscale Funnel)" | Rode `tailscale funnel reset` e use só o botão *Ativar acesso pelo celular*. |
| A câmera não abre no celular | Use o endereço `https://…ts.net` (não o `http://` do computador), ou *Tirar foto do código*. |
| Onde estão os dados? | Em *Configurações › Acesso pelo celular* aparece a pasta. Backups ficam na subpasta `backups`. |

Mais detalhes: seção **Instalação** do [`README.md`](README.md) e o [`SECURITY.md`](SECURITY.md).
