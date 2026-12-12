#!/usr/bin/env node
/**
 * Runs the Capacitor CLI on a Node version older than the one it asks for.
 *
 * @capacitor/cli 9 refuses to start on Node < 24 and, with TypeScript 7, can
 * only read capacitor.config.ts through Node's own type stripping. The commands
 * we use (add, sync, copy, update) work fine on Node 22.6+, so this wrapper
 * calls the CLI entry directly and turns type stripping on when it is not
 * already. On Node 24+ plain `npx cap ...` does the same thing.
 *
 *   node resources/cap.cjs sync android      (from app/)
 */
'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const appDir = path.resolve(__dirname, '..');
const stripsTypes = Boolean(process.features && process.features.typescript);

if (!stripsTypes && !process.execArgv.includes('--experimental-strip-types')) {
  const result = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', __filename, ...process.argv.slice(2)],
    { stdio: 'inherit', cwd: appDir },
  );
  process.exit(result.status === null ? 1 : result.status);
}

process.chdir(appDir);
require(path.join(appDir, 'node_modules', '@capacitor', 'cli', 'dist', 'index.js')).run();
