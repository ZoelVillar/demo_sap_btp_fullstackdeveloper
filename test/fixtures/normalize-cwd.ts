// Jest setup file: normalizes the working directory to its canonical on-disk spelling.
// On Windows the same folder can be reached as `f:\...` or `F:\...`. If the process starts with one
// spelling while `__dirname` uses the other, CAP resolves the project root and its `package.json`
// configuration (mocked users, profiles) inconsistently and `cds.test` services answer 401.
// Tools that launch the test run with a lowercase drive letter (for example the quality-gate hook) hit this.
import fs from 'node:fs';

const canonical = fs.realpathSync.native(process.cwd());
if (canonical !== process.cwd()) {
  process.chdir(canonical);
}
