import { execFileSync } from 'node:child_process';

// NestJS needs the decorator metadata emitted by tsc.
execFileSync(process.execPath, ['--run', 'build'], { stdio: 'inherit' });
await import('./dist/main.js');
