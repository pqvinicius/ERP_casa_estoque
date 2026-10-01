#!/usr/bin/env bash
# Publica o MESMO código no projeto Apps Script de DEV ou de PROD (cada um com sua planilha).
# Uso: dev/clasp-env.sh dev|prod [push|deploy]
# Pré-requisito: .clasp.dev.json e .clasp.prod.json com {"scriptId":"<id do projeto>","rootDir":"."}
set -euo pipefail
env="${1:?Informe dev ou prod}"; action="${2:-push}"
file=".clasp.${env}.json"
[ -f "$file" ] || { echo "Crie $file com {\"scriptId\":\"...\",\"rootDir\":\".\"} (ID em Configurações do projeto)."; exit 1; }
node dev/static-check.js
node dev/run-gas-tests.js > /dev/null
cp "$file" .clasp.json
clasp push --force
if [ "$action" = "deploy" ]; then
  version="$(grep -o "VERSION: '[^']*'" Config.gs | head -1 | cut -d"'" -f2)"
  clasp deploy --description "v${version} (${env})"
fi
echo "Publicado em ${env}. No editor desse projeto, execute setEnvironment$( [ "$env" = dev ] && echo Dev || echo Prod )."
