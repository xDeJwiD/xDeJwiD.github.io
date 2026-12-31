'use strict';
const { spawnSync } = require('node:child_process');
const file = process.argv[2];
if (!['browser.cjs', 'visual.cjs'].includes(file)) throw Error('Choose browser.cjs or visual.cjs');
const engines = process.env.ENGINE ? [process.env.ENGINE] : ['chromium', 'firefox', 'webkit'];
for (const engine of engines) {
  console.log('\n' + file + ' / ' + engine);
  const result = spawnSync(process.execPath, ['--test', file], {
    cwd: __dirname, stdio: 'inherit', env: { ...process.env, ENGINE: engine }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}
