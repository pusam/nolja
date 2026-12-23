# Nolja offline server: serves this folder at http://localhost:8765 so Chrome/Edge allow Joy-Con (WebHID).
#   Started by start-game.bat. Test: node tools/test_launch.js
#   Keep this file plain ASCII (Windows PowerShell 5.1 reads it in the local code page).
#   - Running it again while it is open just reopens the same page (same port keeps settings and Joy-Con permission).
#   - If 8765 is taken by another program, it uses the next free port up to 8775.
param([int]$FirstPort = 8765, [switch]$NoBrowser)

$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$ports = $FirstPort..($FirstPort + 10)
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json'; '.txt' = 'text/plain; charset=utf-8'
  '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.webp' = 'image/webp'
}

function Open-Page($url) {
  if ($NoBrowser) { return }
  foreach ($browser in 'chrome', 'msedge') { try { Start-Process $browser $url -ErrorAction Stop; return } catch {} }
  Start-Process $url
}

# Is the program on this port another copy of this server?
function Test-Nolja($port, $seconds) {
  try { return [bool](Invoke-WebRequest -UseBasicParsing -TimeoutSec $seconds "http://localhost:$port/").Headers['X-Nolja'] } catch { return $false }
}
function Exit-Reopen($port) {
  Write-Host "Nolja is already running at port $port, opening it again."
  Open-Page "http://localhost:$port/"
  exit 0
}

function Send-File($context) {
  $answer = $context.Response
  $answer.AddHeader('X-Nolja', '1')
  $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath.TrimStart('/'))
  if ($path -match '\.\.') { $answer.StatusCode = 404; return }
  $file = Join-Path $root $path
  if ($path -and -not $path.EndsWith('/') -and (Test-Path -LiteralPath $file -PathType Container)) { $answer.Redirect("/$path/"); return }
  if (-not $path -or $path.EndsWith('/')) { $file = Join-Path $file 'index.html' }
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { $answer.StatusCode = 404; return }
  try { $bytes = [IO.File]::ReadAllBytes($file) } catch { $answer.StatusCode = 500; return }
  $type = $types[[IO.Path]::GetExtension($file).ToLower()]
  if ($type) { $answer.ContentType = $type }
  $answer.ContentLength64 = $bytes.Length
  if ($context.Request.HttpMethod -ne 'HEAD') { $answer.OutputStream.Write($bytes, 0, $bytes.Length) }
}

# Knock on all ports at once (a closed port takes a while to say no, one after another took over ten seconds)
$knocks = @{}
foreach ($port in $ports) { $client = New-Object Net.Sockets.TcpClient; $knocks[$port] = @{ client = $client; task = $client.ConnectAsync('127.0.0.1', $port) } }
Start-Sleep -Milliseconds 250
$busy = @($ports | Where-Object { $knocks[$_].task.Status -eq 'RanToCompletion' })
foreach ($port in $ports) { $knocks[$port].client.Close() }
foreach ($port in $busy) { if (Test-Nolja $port 1) { Exit-Reopen $port } }

$listener = $null
foreach ($port in $ports) {
  if ($busy -contains $port) { Write-Host "Port $port is in use, trying the next one"; continue }
  $try = New-Object Net.HttpListener
  $try.Prefixes.Add("http://localhost:$port/")
  try { $try.Start(); $listener = $try; break } catch { $try.Close() }
  if (Test-Nolja $port 4) { Exit-Reopen $port }   # double-clicked twice in a row: the first one got here just before us
}
if (-not $listener) { Write-Host "Could not open any port between $($ports[0]) and $($ports[-1])."; exit 1 }

Open-Page "http://localhost:$port/"
Write-Host "Nolja is running at http://localhost:$port/  (close this window to stop)"
while ($listener.IsListening) {
  $context = $listener.GetContext()
  try { Send-File $context } catch {}               # the page was closed half way: keep serving
  try { $context.Response.Close() } catch {}
}
