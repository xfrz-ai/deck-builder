# Installs the WKND Deck connector on Windows. It lets the online editor at
# https://deck-builder.xfrz-ai.workers.dev use the Claude Code or Codex that
# is installed and logged in on this computer.
#
#   $env:WKND_CODE='<CODE>'; irm https://deck-builder.xfrz-ai.workers.dev/connector/install.ps1 | iex
#   $env:WKND_CODE='uninstall'; irm https://deck-builder.xfrz-ai.workers.dev/connector/install.ps1 | iex
#
# It puts Node.js and the connector in %USERPROFILE%\.wknd-deck\connector,
# starts the connector now and at every login, and pairs the browser that
# showed <CODE>. How it works: docs/web-connector.md in the project.
#
# Everything runs inside one script block and ends with `return`, never
# `exit`, so the PowerShell window stays open.

& {
  $ErrorActionPreference = 'Stop'
  # Invoke-WebRequest is very slow with its progress bar in Windows PowerShell.
  $ProgressPreference = 'SilentlyContinue'

  $origin = 'https://deck-builder.xfrz-ai.workers.dev'
  # Only for testing against a local editor.
  if ($env:WKND_CONNECTOR_DEV -eq '1' -and $env:WKND_CONNECTOR_ORIGIN) { $origin = $env:WKND_CONNECTOR_ORIGIN }
  $dir = if ($env:WKND_CONNECTOR_HOME) { $env:WKND_CONNECTOR_HOME } else { Join-Path $env:USERPROFILE '.wknd-deck\connector' }
  $nodeVersion = 'v24.23.0'
  $arg = "$env:WKND_CODE"
  $env:WKND_CODE = $null
  $node = Join-Path $dir 'runtime\node.exe'
  $launcher = Join-Path $dir 'launcher.cjs'

  if ($arg -eq 'uninstall') {
    if ((Test-Path $node) -and (Test-Path $launcher)) { & $node $launcher uninstall } else { Write-Host 'WKND Deck is not installed on this computer.' }
    return
  }
  if ($arg -notmatch '^[A-Za-z0-9]{6,12}$') {
    Write-Host 'WKND Deck: the pairing code is missing. Copy the command from the browser again.'
    return
  }

  switch ($env:PROCESSOR_ARCHITECTURE) {
    'AMD64' { $platform = 'win-x64'; $nodeSha256 = '7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772' }
    'ARM64' { $platform = 'win-arm64'; $nodeSha256 = 'aae1d7736df4a9ba8d29aa4e15690b067f3444d19c1988ffddc9edfa7e9fc348' }
    default { Write-Host 'WKND Deck needs 64-bit Windows.'; return }
  }

  New-Item -ItemType Directory -Force -Path $dir | Out-Null

  # Node.js for the connector only, so nothing else on the computer changes.
  $current = if (Test-Path $node) { & $node --version } else { '' }
  if ($current -ne $nodeVersion) {
    # A running connector keeps node.exe locked.
    if ((Test-Path $node) -and (Test-Path $launcher)) { & $node $launcher stop | Out-Null }
    Write-Host "Downloading Node.js $nodeVersion for WKND Deck..."
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('wknd-deck-' + [guid]::NewGuid())
    New-Item -ItemType Directory -Path $tmp | Out-Null
    $zip = Join-Path $tmp 'node.zip'
    Invoke-WebRequest -Uri "https://nodejs.org/dist/$nodeVersion/node-$nodeVersion-$platform.zip" -OutFile $zip -UseBasicParsing
    if ((Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower() -ne $nodeSha256) {
      Remove-Item -Recurse -Force $tmp
      Write-Host 'WKND Deck: the Node.js download is damaged. Run the command again.'
      return
    }
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $runtime = Join-Path $dir 'runtime'
    if (Test-Path $runtime) { Remove-Item -Recurse -Force $runtime }
    Move-Item (Join-Path $tmp "node-$nodeVersion-$platform") $runtime
    Remove-Item -Recurse -Force $tmp
  }

  Invoke-WebRequest -Uri "$origin/connector/launcher.cjs" -OutFile "$launcher.download" -UseBasicParsing
  Move-Item -Force "$launcher.download" $launcher

  & $node $launcher install $arg
}
