# Servidor local (Node.js + TypeScript + SQLite) acessado pela Tailscale, no lugar do Apps Script

O app nasceu em Google Apps Script com a planilha como banco. Para ser open source e cada **Casa** rodar a própria cópia sem depender da infraestrutura de ninguém, o servidor passa a rodar no PC da Casa, em Node.js + TypeScript com SQLite, e os celulares o acessam só pela Tailscale (`tailscale serve`): HTTPS automático, nada exposto à internet e a identidade de cada **Morador** vem da Tailscale, sem senhas no app. Node foi escolhido porque a lógica e os testes atuais já são JavaScript. A versão Apps Script fica congelada na tag `v4.8-appscript`.

## Considered Options

- **Continuar no Apps Script**: descartado; prende cada instalação a uma conta Google, a URL do Web App é o único controle de acesso e o iframe impede PWA real e câmera ao vivo.
- **Python (FastAPI) ou Go**: descartados; seriam reescrita total, sem aproveitar a lógica nem os testes existentes.
- **PostgreSQL**: descartado; exige um servidor à parte, e o SQLite (um arquivo, backup = copiar o arquivo) basta para uma Casa.
- **Login próprio (usuário e senha)**: descartado; a Tailscale já autentica e evita guardar senhas.

## Consequences

- O celular só sincroniza quando alcança o PC; por isso o app é offline-first (ADR 0003).
- Para leigos, a distribuição é um executável único por sistema (Node SEA, sem assinatura, o que gera aviso do Windows e do macOS); para quem tem servidor, Docker Compose.
- Recursos que só existiam no Google saem (OCR do Drive) ou mudam (backup vira cópia do SQLite numa pasta configurável).
