const { existsSync } = require('fs');
const { join } = require('path');
const { exec, error } = require('shelljs');

const getConfig = require('./getConfig');
const logger = require('./logger');
const { getOS } = require('./util');

const { debug, arch } = getConfig();

const build = async (cb) => {
  let scriptStr;
  switch (getOS()) {
    case 'mac':
      scriptStr = debug ? 'build_mac_debug' : 'build_mac_release';
      break;
    case 'win32':
      if (arch === 'x64') {
        scriptStr = debug
          ? 'build_windows_x64_debug'
          : 'build_windows_x64_release';
      } else {
        scriptStr = debug
          ? 'build_windows_win32_debug'
          : 'build_windows_win32_release';
      }
      break;
    default:
      break;
  }
  const examplePackage = join(__dirname, '../example/package.json');
  scriptStr = `npm run ${scriptStr}`;
  if (existsSync(examplePackage)) {
    const { electron } = require(examplePackage).devDependencies;
    scriptStr += ` -- --runtime electron --runtime-version ${electron}`;
  }
  logger.info(`Will to run: ${scriptStr}`);
  await exec(scriptStr, { silent: false });
  const err = error();
  if (err) throw err;
  cb();
};

module.exports = build;
