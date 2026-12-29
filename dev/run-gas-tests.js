/** Executa runRegressionTests() do Tests.js (src/domain) contra o mock. `node dev/run-gas-tests.js` */
'use strict';
const path = require('path');
const {loadGas} = require('./load-gas');
const {context} = loadGas(path.join(__dirname, '..', 'src', 'domain'), {quiet: true});
const report = context.runRegressionTests();
report.results.forEach(r => console.log(`${r.status === 'PASSOU' ? 'PASSOU' : 'FALHOU'}  [${r.suite.split(' — ')[0]}] ${r.teste}${r.erro ? '  → ' + r.erro : ''}`));
console.log(`\nTotal: ${report.passed} passaram, ${report.failed} falharam`);
process.exit(report.failed ? 1 : 0);
