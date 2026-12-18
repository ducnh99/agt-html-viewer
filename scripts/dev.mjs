import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startMongo } from './mongo.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const children = [];
let mongo;
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (process.platform === 'win32') {
      await new Promise(resolve => spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('close', resolve));
    } else child.kill('SIGTERM');
  }
  if (mongo) await mongo.stop();
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop());

try {
  if (!process.argv.includes('--external-db')) mongo = await startMongo();
  for (const workspace of ['server', 'client']) {
    const child = spawn(process.execPath, [process.env.npm_execpath, 'run', 'dev', '--workspace', workspace], {
      cwd: root, stdio: 'inherit', windowsHide: true,
    });
    children.push(child);
    child.on('error', error => { console.error(error); void stop(1); });
    child.on('exit', code => { if (!stopping) void stop(code || 1); });
  }
} catch (error) { console.error(error); await stop(1); }
