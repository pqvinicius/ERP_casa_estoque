# Roadmap do produto (privado)

Fica fora do git (`.local/` está no `.gitignore`). O `ROADMAP.md` da raiz é público e só deve ter o que pode ser divulgado.

Princípio: o app vive ou morre pela facilidade de registro. Toda fase que aumenta o trabalho de registrar só entra depois de um portão com dados de uso.

## Agora — correções da revisão das telas

- [ ] #23 Modo mercado com orçamento do mês estourado
- [ ] #24 Conteúdo empurrado para baixo no computador
- [ ] #25 Quadros de preço cortados no computador
- [ ] #26 R$ 0,00 em produto sem compras

Saem juntas como 5.1.1.

## Fase 1 — Usar sem o PC ligado (5.2–5.3)

Essencial. Sem isso o app não funciona no mercado.

- PWA instalável (ícone na tela inicial, tela cheia, abre sem servidor).
- Offline em tudo, exceto editar cadastro e importar cupom (ADR 0003).
- Regras de conflito: estoque soma deltas, compras só acrescentam, lista vale o horário mais recente do celular, compra reativa produto arquivado.
- Documento de produto: `docs/product/` (a escrever com `/create-product`).

## Fase 2 — Primeiro "uau" sem registro novo (5.4)

Tudo sai dos dados que já existem (`estoque_antes`/`estoque_depois` em cada movimentação, previsões, preços normalizados). Interface 2D, na tela de Locais.

- **Máquina do tempo:** escolher um dia e ver o estoque de cada local naquela data.
- **Se eu parar de comprar hoje:** quantos dias dura cada local e qual essencial acaba primeiro, com quanto custa garantir mais 30 dias. Sempre com o aviso de "consumo aparente" e faixa de incerteza.
- Morador no histórico ("Ana consumiu 2 ovos"), que já estava previsto.

## Fase 3 — Medir a adesão (3 a 4 semanas, junto com a fase 2)

Métricas tiradas de `movimentacoes`, sem instrumentação nova:

- dias com registro por semana;
- taxa de correção (correções ÷ movimentações), proxy de estoque que se afastou da realidade;
- produtos sem nenhuma movimentação há mais de 14 dias.

Desenho: ABAB (semanas alternadas com e sem a tela da fase 2). Duas pessoas mostram tendência, não prova.

**Portão:** só seguir para a fase 5 se os dias com registro não caírem e a taxa de correção não subir.

## Fase 4 — Infraestrutura e migração (5.5–5.6)

- Importador .xlsx da versão Apps Script.
- Docker Compose para quem tem servidor em casa.
- Pasta de backup configurável e aviso quando estiver no próprio PC.
- Medir P50/P95 reais (Diagnóstico) antes de qualquer otimização; candidato óbvio: `renderAll()` redesenhar só a tela ativa.

## Fase 5 — Wrapped e inflação pessoal (6.x)

- Retrospectiva mensal e anual em formato de stories.
- Inflação da casa: índice de cesta fixa (Laspeyres) sobre preço normalizado, só com produtos comparáveis pela mesma unidade; avisar que superestima quando há troca de marca.

## Fase 6 — Protótipo 3D descartável (condicional ao portão da fase 3)

- Só a cozinha: geladeira com porta animada, freezer, armário, fruteira, 10 produtos, dados fictícios.
- Three.js carregado só ao abrir a casa; metas: ≥30 FPS no celular, cena inicial ≤5 MB.
- Pergunta a responder: ver a casa aumenta o registro (mesmo ABAB da fase 3)? Se não, a casa 3D vira enfeite opcional, não navegação principal.

## Condicionais (só com evidência)

- **Estoque distribuído entre lugares + transferências:** antes, contar quantos produtos de fato ficam divididos na casa. Se forem poucos, uma observação no produto resolve. Exigiria tabelas relacionais nativas (sair da camada de planilha aos poucos).
- **Patrimônio, manutenção, pets:** cada um traz cadastro novo; entrar um por vez.
- **Mordomo, foto da geladeira, voz, realidade aumentada:** só com processamento local ou gratuito ("sem API paga"); o Gemini gratuito é opcional e tem cota.

## Fora de cogitação

- Várias Casas por instalação (contraria o glossário e o modelo de segurança do self-hosted).
- Qualquer função central que dependa de serviço pago ou de infraestrutura do autor.
