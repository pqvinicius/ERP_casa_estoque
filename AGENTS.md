# Instruções para agentes

## Regra de arquitetura obrigatória

Não aceite nem produza uma implementação monolítica em um único `Code.gs`/`code.gs` acompanhado de um único HTML com CSS e JavaScript embutidos quando houver separação lógica possível.

Este projeto já possui tamanho suficiente para que essa concentração seja dívida técnica. Modularização é critério de aceite, não preferência estética.

- Mantenha `code.gs` como uma fachada fina de endpoints públicos.
- Coloque regras de negócio no arquivo `.gs` do domínio correspondente.
- Mantenha `Index.html` apenas como shell de composição.
- Separe marcação, estilos, estado/API, renderização, ações e inicialização nos parciais existentes.
- Crie um novo módulo quando uma responsabilidade nova não se encaixar claramente nos módulos atuais.
- Não duplique helpers nem faça acesso direto ao Sheets a partir da camada de domínio; use o repositório.
- Preserve o carregamento em batch, os IDs estáveis, `LockService` nas mutações e o histórico de movimentações.

Uma alteração só está concluída quando:

1. todos os arquivos referenciados existem;
2. chamadas do frontend possuem endpoint correspondente;
3. `setupApp()` continua idempotente;
4. `healthCheck()` não introduz novos problemas;
5. os fluxos afetados funcionam em viewport mobile e desktop;
6. não há texto com codificação corrompida;
7. o README é atualizado se a arquitetura ou instalação mudar;
8. o `CHANGELOG.md` recebe uma entrada da versão (o que mudou, migração e implantação necessárias) e `APP.VERSION`/`APP.SCHEMA_VERSION` são incrementados quando aplicável.
