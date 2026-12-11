set -e
set -x

outterZipName="electronDemo.zip"

example_sdk_mode=${1:-1}

example_electron_version=${2:-'18.2.3'}

echo example_sdk_mode: $example_sdk_mode
echo example_electron_version: $example_electron_version

packExample() {
  rm $outterZipName || true
  pushd $1
  echo 当前工作路径:$(pwd)
  # Keep the committed lockfile so Node 16 does not resolve newer incompatible dependencies.
  rm -rf node_modules dist || true

  yarn config set registry https://registry.npmmirror.com

  # Use the same Electron runtime mirror already configured for Windows CI.
  export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
  # Nested npm scripts also pass npm config to the Electron downloader.
  export npm_config_electron_mirror="$ELECTRON_MIRROR"
  export NPM_CONFIG_ELECTRON_MIRROR="$ELECTRON_MIRROR"

  if [ "$3" -eq 1 ]; then
    yarn config set agora-electron-sdk-pre-built 0
  else
    npm config delete agora_electron_sdk_pre_built
    yarn config delete agora-electron-sdk-pre-built
  fi

  if [ -n "$2" ]; then
    echo 选择了 electron_version:$2
    yarn add --dev electron@$2
  else
    echo 安装example 依赖
    yarn install
  fi

  if [ "$3" -eq 1 ]; then
    rm -rf node_modules/agora-electron-sdk/build
    cp -P -R ../Electron-*/* node_modules/agora-electron-sdk/
  fi

  export USE_HARD_LINKS=false
  # Keep builder options consistent with the npm lifecycle environment.
  yarn dist:mac --config.electronDownload.mirror="$ELECTRON_MIRROR"

  set -- dist/Agora-Electron-API-Example-*.zip
  if [ ! -f "$1" ]; then
    echo "No packaged Demo archives found" >&2
    return 1
  fi
  if [ "$#" -eq 1 ]; then
    cp -f "$1" "../${outterZipName}"
  else
    # Keep both architecture-specific archives in the single CI output file.
    zip -0 -j "../${outterZipName}" "$@"
  fi
  popd
}

packExample example $example_electron_version $example_sdk_mode
