/**
 * Executa uma função pública do domínio sobre os dados da Casa, no lugar do "Executar" do editor do Apps Script.
 * Uso: npm run casa -- <função> [argumentos JSON...]
 *   npm run casa -- healthCheck
 *   npm run casa -- migrateToLatestVersion
 *   npm run casa -- createBackup
 *   npm run casa -- setEnvironmentDev
 * Pare o servidor antes de rodar funções que alteram dados (o servidor guarda os dados em memória).
 */
import path from 'node:path';
import {createRuntime} from './runtime.ts';

const [fn, ...raw] = process.argv.slice(2);
if (!fn) { console.error('Informe a função. Ex.: npm run casa -- healthCheck'); process.exit(2); }
const args = raw.map(value => { try { return JSON.parse(value); } catch { return value; } });
const dataDir = path.resolve(process.env.CASA_DATA_DIR || path.join(import.meta.dirname, '..', '..', 'data'));
const runtime = createRuntime({dataDir, quiet: true});
try {
  const result = runtime.call(fn, args, {login: 'local', name: 'Linha de comando'});
  console.log(JSON.stringify(result ?? null, null, 2));
} catch (error) {
  console.error('Erro:', (error as Error).message);
  process.exitCode = 1;
} finally {
  runtime.close();
}
