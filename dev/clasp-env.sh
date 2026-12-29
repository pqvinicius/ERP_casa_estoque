#!/usr/bin/env bash
# Publica o MESMO código no projeto Apps Script de DEV ou de PROD (cada um com sua planilha).
# Uso: [WEBAPP_MODE=eu|familia] dev/clasp-env.sh dev|prod [push|deploy]
# Pré-requisito: .clasp.dev.json e .clasp.prod.json com {"scriptId":"<id do projeto>","rootDir":"."}
set -euo pipefail
env="${1:?Informe dev ou prod}"; action="${2:-push}"
file=".clasp.${env}.json"
[ -f "$file" ] || { echo "Crie $file com {\"scriptId\":\"...\",\"rootDir\":\".\"} (ID em Configurações do projeto)."; exit 1; }
cp "$file" .clasp.json
# Modo de acesso: WEBAPP_MODE=eu|familia, ou o arquivo .webapp-mode (fora do git). Padrão: eu.
node dev/push.js ${WEBAPP_MODE:-}
if [ "$action" = "deploy" ]; then
  version="$(grep -o "VERSION: '[^']*'" Config.gs | head -1 | cut -d"'" -f2)"
  npx --yes @google/clasp@3 deploy --description "v${version} (${env})"
fi
echo "Publicado em ${env}. No editor desse projeto, execute setEnvironment$( [ "$env" = dev ] && echo Dev || echo Prod )."
