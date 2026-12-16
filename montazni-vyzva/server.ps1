# Montážní výzva – malý server pro notebook (Windows PowerShell 5.1 i PowerShell 7)
# Spouští se přes Spustit.bat. Pošle aplikaci do prohlížeče a předává stav obrazovky
# na displej v síti (Android, televize…). Kontakty soutěžících notebook nikdy neopustí.
param([int]$Port = 8765, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$app = Get-ChildItem -LiteralPath $root -Filter 'Mont*.html' | Select-Object -First 1
if (-not $app) { Write-Host 'Ve složce chybí soubor aplikace (Montážní výzva ZRO.html).' -ForegroundColor Red; exit 1 }

$utf8 = New-Object Text.UTF8Encoding($false)
$state = $null          # posledni stav od obsluhy (JSON text, bez kontaktu)
$stateRev = -1          # jeho cislo verze z aplikace
$seq = 0                # pocitadlo zmen pro displej
$beat = 0               # kdy se naposledy ozval displej (ms)
$beatFrom = ''

function NowMs { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
function Addresses {
  $list = @()
  foreach ($ni in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($ni.OperationalStatus -ne 'Up' -or $ni.NetworkInterfaceType -eq 'Loopback') { continue }
    $p = $ni.GetIPProperties()
    $gw = @($p.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' -and $_.Address.ToString() -ne '0.0.0.0' }).Count -gt 0
    foreach ($u in $p.UnicastAddresses) {
      $a = $u.Address
      if ($a.AddressFamily -ne 'InterNetwork') { continue }
      $s = $a.ToString()
      if ($s.StartsWith('169.254.') -or $s.StartsWith('127.')) { continue }
      $list += [pscustomobject]@{ ip = $s; gw = $gw; hot = $s -eq '192.168.137.1' }
    }
  }
  # nejdriv site s branou (Wi-Fi, kabel), pak hotspot notebooku, nakonec ostatni
  @($list | Sort-Object @{e = { -not $_.gw }}, @{e = { -not $_.hot }} | ForEach-Object { $_.ip } | Select-Object -Unique)
}
function JsonStr([string]$s) { '"' + ($s -replace '\\', '\\' -replace '"', '\"') + '"' }

function Send($stream, [int]$code, [string]$type, [byte[]]$body, [string]$extra = '') {
  $reason = @{ 200 = 'OK'; 204 = 'No Content'; 400 = 'Bad Request'; 403 = 'Forbidden'; 404 = 'Not Found'; 405 = 'Method Not Allowed'; 413 = 'Payload Too Large' }[$code]
  if (-not $body) { $body = [byte[]]@() }
  $h = "HTTP/1.1 $code $reason`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n$extra`r`n"
  $hb = [Text.Encoding]::ASCII.GetBytes($h)
  $stream.Write($hb, 0, $hb.Length)
  if ($body.Length) { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
}
function SendJson($stream, [string]$json) { Send $stream 200 'application/json; charset=utf-8' ($utf8.GetBytes($json)) }

function Handle($c) {
  $stream = $c.Client.GetStream()
  $raw = $c.Buf.ToArray()
  $text = [Text.Encoding]::ASCII.GetString($raw, 0, $c.HeadEnd)
  $lines = $text -split "`r`n"
  $first = $lines[0] -split ' '
  $method = $first[0]; $target = $first[1]
  $path = ($target -split '\?')[0]
  $query = if ($target.Contains('?')) { $target.Substring($target.IndexOf('?') + 1) } else { '' }
  $remote = $c.Client.Client.RemoteEndPoint.Address
  $local = [Net.IPAddress]::IsLoopback($remote) -or ($remote.IsIPv4MappedToIPv6 -and [Net.IPAddress]::IsLoopback($remote.MapToIPv4()))
  $q = @{}
  foreach ($kv in ($query -split '&')) { if ($kv) { $p = $kv -split '=', 2; $q[$p[0]] = if ($p.Count -gt 1) { [Uri]::UnescapeDataString($p[1]) } else { '' } } }

  if ($method -eq 'GET' -and ($path -eq '/' -or $path -eq '/index.html' -or $path -eq '/tv' -or $path -eq '/tv/')) {
    $bytes = [IO.File]::ReadAllBytes($app.FullName)
    Send $stream 200 'text/html; charset=utf-8' $bytes
    return
  }
  if ($path -eq '/api/state' -and $method -eq 'GET') {
    $t = NowMs
    if ($q['scr'] -eq '1') { $script:beat = $t; $script:beatFrom = $(if ($remote.IsIPv4MappedToIPv6) { $remote.MapToIPv4().ToString() } else { $remote.ToString() }) }
    $since = -1; [void][int]::TryParse([string]$q['seq'], [ref]$since)
    $age = if ($script:beat) { $t - $script:beat } else { -1 }
    $json = '{"now":' + $t + ',"seq":' + $script:seq + ',"rev":' + $script:stateRev + ',"scrAge":' + $age
    if ($script:state -and $since -ne $script:seq) { $json += ',"state":' + $script:state }
    SendJson $stream ($json + '}')
    return
  }
  if ($path -eq '/api/state' -and $method -eq 'POST') {
    if (-not $local) { Send $stream 403 'text/plain' ($utf8.GetBytes('Jen z notebooku.')); return }
    $body = $utf8.GetString($raw, $c.HeadEnd + 4, $raw.Length - $c.HeadEnd - 4)
    $rev = -1
    if ($body -match '^\{"rev":(-?\d+),') { $rev = [int]$Matches[1] } else { Send $stream 400 'text/plain' $null; return }
    $script:state = $body; $script:stateRev = $rev; $script:seq++
    SendJson $stream ('{"now":' + (NowMs) + ',"seq":' + $script:seq + ',"rev":' + $rev + '}')
    return
  }
  if ($path -eq '/api/info' -and $method -eq 'GET') {
    $urls = @(Addresses | ForEach-Object { JsonStr ("http://" + $_ + ':' + $Port + '/tv') })
    SendJson $stream ('{"now":' + (NowMs) + ',"urls":[' + ($urls -join ',') + ']}')
    return
  }
  if ($path -eq '/favicon.ico') { Send $stream 204 'text/plain' $null; return }
  Send $stream 404 'text/plain; charset=utf-8' ($utf8.GetBytes('Nenalezeno'))
}

# --- start ---
try {
  try {
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::IPv6Any, $Port)
    $listener.Server.DualMode = $true   # localhost i IPv4 adresa v síti
    $listener.Start()
  } catch [Net.Sockets.SocketException] {
    if ($_.Exception.SocketErrorCode -eq 'AddressAlreadyInUse') { throw }
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Any, $Port)
    $listener.Start()
  }
} catch {
  Write-Host ''
  Write-Host "Port $Port je obsazený. Aplikace už nejspíš běží v jiném okně – zavřete ho a spusťte znovu." -ForegroundColor Red
  exit 1
}

$ips = @(Addresses)
Write-Host ''
Write-Host '  MONTÁŽNÍ VÝZVA běží. Toto okno nechte otevřené (minimalizovat jde).' -ForegroundColor Green
Write-Host ''
Write-Host "  Obsluha na notebooku:  http://localhost:$Port/"
if ($ips.Count) {
  Write-Host '  Na displeji otevřete:' -NoNewline
  Write-Host ("  http://" + $ips[0] + ":$Port/tv") -ForegroundColor Yellow
  foreach ($ip in ($ips | Select-Object -Skip 1)) { Write-Host ("        (jiná síť:  http://" + $ip + ":$Port/tv)") -ForegroundColor DarkGray }
} else {
  Write-Host '  Notebook není připojený k žádné síti. Připojte ho k Wi-Fi nebo zapněte hotspot.' -ForegroundColor Red
}
Write-Host ''
Write-Host '  Ukončení: zavřete toto okno.'
Write-Host ''
if (-not $NoBrowser) { Start-Process "http://localhost:$Port/" }

$conns = New-Object Collections.ArrayList
$wasScr = $false
while ($true) {
  $busy = $false
  while ($listener.Pending()) {
    $cl = $listener.AcceptTcpClient()
    $cl.NoDelay = $true
    [void]$conns.Add([pscustomobject]@{ Client = $cl; Buf = New-Object IO.MemoryStream; HeadEnd = -1; Need = -1; At = [Environment]::TickCount })
    $busy = $true
  }
  foreach ($c in @($conns)) {
    $done = $false
    try {
      $sock = $c.Client
      if ($sock.Available -gt 0) {
        $busy = $true
        $buf = New-Object byte[] ([Math]::Min($sock.Available, 1048576))
        $n = $sock.GetStream().Read($buf, 0, $buf.Length)
        $c.Buf.Write($buf, 0, $n)
        if ($c.Buf.Length -gt 8388608) { Send $sock.GetStream() 413 'text/plain' $null; $done = $true }
        if ($c.HeadEnd -lt 0) {
          $arr = $c.Buf.ToArray()
          $c.HeadEnd = [Text.Encoding]::ASCII.GetString($arr).IndexOf("`r`n`r`n")
          if ($c.HeadEnd -ge 0) {
            $head = [Text.Encoding]::ASCII.GetString($arr, 0, $c.HeadEnd)
            $len = 0
            if ($head -match '(?im)^Content-Length:\s*(\d+)') { $len = [int]$Matches[1] }
            $c.Need = $c.HeadEnd + 4 + $len
          }
        }
        if (-not $done -and $c.Need -ge 0 -and $c.Buf.Length -ge $c.Need) { Handle $c; $done = $true }
      } elseif (-not $sock.Connected -or ([Environment]::TickCount - $c.At) -gt 15000) { $done = $true }
      elseif ($sock.Client.Poll(0, [Net.Sockets.SelectMode]::SelectRead) -and $sock.Available -eq 0) { $done = $true }
    } catch { $done = $true }
    if ($done) { try { $c.Client.Close() } catch {}; $conns.Remove($c) }
  }
  $on = $beat -and ((NowMs) - $beat) -lt 3500
  if ($on -ne $wasScr) {
    $wasScr = $on
    if ($on) { Write-Host ("  " + (Get-Date -Format 'HH:mm:ss') + "  Displej připojen ($beatFrom)") -ForegroundColor Green }
    else { Write-Host ("  " + (Get-Date -Format 'HH:mm:ss') + '  Displej se odpojil') -ForegroundColor DarkYellow }
  }
  if (-not $busy) { Start-Sleep -Milliseconds 4 }
}
