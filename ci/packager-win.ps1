$ErrorActionPreference = "Stop"

# nvm's Program Files symlink can break ref-napi's node-gyp-build command.
# Invoke Yarn with the real Node executable and keep native child processes on it.
$nodeExecutable = (& node -p "require('fs').realpathSync(process.execPath)")
if ($LASTEXITCODE -ne 0 -or [String]::IsNullOrWhiteSpace($nodeExecutable)) {
  throw "Cannot resolve the real Node executable for Demo packaging."
}
$nodeExecutable = $nodeExecutable.Trim()
$nodeDirectory = Split-Path -Parent $nodeExecutable
$env:PATH = "$nodeDirectory;$env:PATH"
$env:npm_node_execpath = $nodeExecutable

$yarnCommandDirectory = Split-Path -Parent (Get-Command yarn.cmd -ErrorAction Stop).Source
$yarnScript = @(
  (Join-Path $nodeDirectory "node_modules/yarn/bin/yarn.js"),
  (Join-Path $yarnCommandDirectory "node_modules/yarn/bin/yarn.js"),
  (Join-Path $yarnCommandDirectory "../lib/cli.js")
) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (-not $yarnScript) {
  throw "Cannot locate the installed Yarn CLI for Demo packaging."
}

function Invoke-Yarn {
  & $script:nodeExecutable $script:yarnScript @args
  if ($LASTEXITCODE -ne 0) {
    throw "Yarn failed with exit code $LASTEXITCODE`: $($args -join ' ')"
  }
}

$chooseExampleType=$args[0]
$example_sdk_mode=$args[1]
$electronVersion=$args[2]
$outterZipName="electronDemo.zip"

pushd example
Invoke-Yarn config set registry https://registry.npmmirror.com

function ChooseArch($type)
{
  # remove node_modules
  Remove-Item -Path node_modules -Recurse -Force -ErrorAction Ignore;
  if ($type -eq "ia32") {
    write-host("ChooseArch ia32")
    Copy-Item -Path ../ci/.npmrc_x32 -Destination ./.npmrc -Force
  } elseif ($type -eq "x64") {
    write-host("ChooseArch x64")
    Copy-Item -Path ../ci/.npmrc_x64 -Destination ./.npmrc -Force
  } else {
    write-host("not set arch type")
  }
}

if ($electronVersion -eq "switchEnv") {
    write-host("switchEnv")
    ChooseArch -type $chooseExampleType
    Invoke-Yarn install
    popd
    return
}

function DistByArch($type)
{
  if ($type -eq "ia32") {
    write-host("distByArch x32")
    Invoke-Yarn dist:win32
  } elseif ($type -eq "x64") {
    write-host("distByArch x64")
    Invoke-Yarn dist:win64
  } else {
    write-host("not set arch type")
  }
}

function Package($archNum,$electronVersion,$example_sdk_mode){
  # remove zip
  Remove-Item -Path ../$outterZipName -Recurse -Force -ErrorAction Ignore;

  # remove dist
  Remove-Item -Path dist -Recurse -Force -ErrorAction Ignore;

  # choose arch
  ChooseArch -type $archNum

  if ($example_sdk_mode -eq 1) {
    Invoke-Yarn config set agora-electron-sdk-pre-built 0
  } else {
    npm config delete agora_electron_sdk_pre_built
    Invoke-Yarn config delete agora-electron-sdk-pre-built
  }

  if ([String]::IsNullOrEmpty($electronVersion))
  {
    Write-Host "安装example 依赖"
    Invoke-Yarn install
  } else {
    Write-Host "选择了 electron_version:$electronVersion"
    Invoke-Yarn add --dev electron@$electronVersion
  }

  if ($example_sdk_mode -eq 1) {
    Remove-Item -Path  node_modules/agora-electron-sdk/build -Recurse -Force -ErrorAction Ignore;
    Remove-Item -Path  node_modules/agora-electron-sdk/js -Recurse -Force -ErrorAction Ignore;
    Remove-Item -Path  node_modules/agora-electron-sdk/type -Recurse -Force -ErrorAction Ignore;
    # copy native sdk
    Copy-Item -Path ../Electron-*/* -Destination node_modules/agora-electron-sdk/ -Recurse -Force
  }

  # dist start
  DistByArch -type $archNum
  # move zip
  Copy-Item -Path dist/Agora-Electron-API-Example-*.zip -Destination ../$outterZipName -Recurse -Force
}

write-host("Package win:1")
Package -archNum $chooseExampleType -electronVersion $electronVersion -example_sdk_mode $example_sdk_mode
popd;

# switch -Regex ($chooseExampleType)
# {
#     1 {
#       write-host("Package win:1")
#       Package -archNum $args[1]
#       Break
#     }
#     2 {
#       write-host("Package win:2")
#       Package -archNum $args[1]
#       Break
#     }
#     3 {
#       write-host("Package win:3")
#       Package -archNum $args[1]
#       Break
#     }
#     4 {"It is four."; Break}
# }

echo "结束"
