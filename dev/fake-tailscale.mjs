#!/usr/bin/env node
// Tailscale de mentira para os testes (CASA_TAILSCALE=dev/fake-tailscale.mjs): responde como o CLI real
// a "status --json", "serve status --json", "serve --bg <porta>" e "serve --https=443 off".
// Estado em FAKE_TAILSCALE_STATE (arquivo com a porta publicada). FAKE_TAILSCALE_MODE=logged-out simula sem login.
import {existsSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
const [cmd, sub, arg] = process.argv.slice(2), state = process.env.FAKE_TAILSCALE_STATE || '/tmp/fake-tailscale-state';
const dns = 'meu-pc.exemplo.ts.net';
if (cmd === 'status') {
  console.log(JSON.stringify(process.env.FAKE_TAILSCALE_MODE === 'logged-out' ? {BackendState: 'NeedsLogin'} : {BackendState: 'Running', Self: {DNSName: dns + '.'}}));
} else if (cmd === 'serve' && sub === 'status') {
  console.log(JSON.stringify(existsSync(state) ? {TCP: {443: {HTTPS: true}}, Web: {[dns + ':443']: {Handlers: {'/': {Proxy: 'http://127.0.0.1:' + readFileSync(state, 'utf8').trim()}}}}} : {}));
} else if (cmd === 'serve' && sub === '--bg') {
  writeFileSync(state, String(arg)); console.log(`Available within your tailnet:\n\nhttps://${dns}/\n|-- proxy http://127.0.0.1:${arg}`);
} else if (cmd === 'serve' && sub === '--https=443' && arg === 'off') {
  rmSync(state, {force: true});
} else { console.error('comando não simulado: ' + process.argv.slice(2).join(' ')); process.exit(1); }
