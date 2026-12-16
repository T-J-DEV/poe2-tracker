const { spawn } = require('node:child_process');
const { join } = require('node:path');

const launcher = join(__dirname, '..', 'run.py');
const tracker = spawn('python3', [launcher, 'dev'], { stdio: 'inherit' });

process.on('SIGINT', () => {});

tracker.on('exit', (code, signal) => {
  process.exitCode = code ?? 1;
});
