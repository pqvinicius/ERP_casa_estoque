# Observabilidade

O projeto não usa plataforma de observabilidade: cada Casa roda o app no próprio PC. O que precisa ficar visível vai para o Diagnóstico do próprio app (`Configurações › Diagnóstico`), alimentado por `Perf.record` no frontend e por `perf_` no domínio, e para o console do servidor.

```
platform: none
logger: console                # console.warn/console.error no servidor, sem dados pessoais
conventions: métricas por endpoint em Perf (Diagnóstico › Copiar relatório); contagens de fila (enfileiradas, enviadas, repetidas, recusadas) e pendências no Diagnóstico; sem painéis nem alertas
```
