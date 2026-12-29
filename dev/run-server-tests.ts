/**
 * Roda a suíte do domínio (runRegressionTests, src/domain/Tests.js) contra o runtime REAL do servidor
 * (SQLite em memória + serviços locais), não contra o mock. `node dev/run-server-tests.ts`
 */
import {createRuntime} from '../src/server/runtime.ts';

const runtime = createRuntime({dataDir: ':memory:', quiet: true});
const report = runtime.call('runRegressionTests') as {results: Array<{status: string; suite: string; teste: string; erro?: string}>; passed: number; failed: number};
report.results.forEach(r => console.log(`${r.status === 'PASSOU' ? 'PASSOU' : 'FALHOU'}  [${r.suite.split(' — ')[0]}] ${r.teste}${r.erro ? '  → ' + r.erro : ''}`));
console.log(`\nTotal (servidor + SQLite): ${report.passed} passaram, ${report.failed} falharam`);
process.exit(report.failed ? 1 : 0);
