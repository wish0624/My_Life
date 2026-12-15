import { spawn } from 'node:child_process';
import { preview } from 'vite';
import { once } from 'node:events';

const build = async (script, ...args) => {
  const child = spawn(process.execPath, [process.env.npm_execpath, 'run', script, '--', ...args],
    { stdio: 'inherit', env: { ...process.env, npm_config_update_notifier: 'false' } });
  const [code] = await once(child, 'exit');
  if (code !== 0) throw new Error(script + ' failed with exit code ' + code);
};

const artifact = process.argv[2] ?? '.qa/MyLife.html';
await build('build');
await build('build:cloud');
await build('build:html', artifact);

const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true }, logLevel: 'error' });
try {
  const { port } = server.httpServer.address();
  process.env.PREVIEW_URL = 'http://127.0.0.1:' + port;
  for (const suite of ['test:model', 'test:server', 'test:account', 'test:film', 'test:plan', 'test:recognition', 'test:vision', 'test:home', 'test:viewport', 'test:workflows', 'test:cloud', 'test:storage', 'test:core', 'test']) {
    await build(suite);
  }
  await build('test:html', artifact, '--cloud');
} finally {
  await server.close();
}
