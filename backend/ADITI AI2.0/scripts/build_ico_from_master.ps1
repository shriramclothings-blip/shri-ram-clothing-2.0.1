# ADITI 5.0 — Build All App Icons & Multi-Resolution Windows ICO from Master PNG
# Reads assets/aditi_logo_master.png (generated high-res emblem) and exports:
#   assets/logo.png       (1024x1024 master)
#   assets/icon.png       (512x512 app icon)
#   assets/icon.ico       (multi-res 16/24/32/48/64/128/256 Windows icon)
#   static/logo.png       (512x512 web brand mark)
#   static/favicon-32.png (32x32 browser tab favicon)
param(
  [string]$RootDir = (Split-Path -Parent $PSScriptRoot),
  [string]$SourcePng = ""
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$assetsDir = Join-Path $RootDir "assets"
$staticDir = Join-Path $RootDir "static"
New-Item -ItemType Directory -Force -Path $assetsDir | Out-Null
New-Item -ItemType Directory -Force -Path $staticDir | Out-Null

if (-not $SourcePng) {
  $SourcePng = Join-Path $assetsDir "aditi_logo_master.png"
}
if (-not (Test-Path $SourcePng)) {
  throw "Master logo PNG not found: $SourcePng"
}

$raw = [System.Drawing.Image]::FromFile($SourcePng)
$srcBmp = New-Object System.Drawing.Bitmap($raw)
$raw.Dispose()

# Center-crop to square if needed
$side = [Math]::Min($srcBmp.Width, $srcBmp.Height)
$sx = [int](($srcBmp.Width - $side) / 2)
$sy = [int](($srcBmp.Height - $side) / 2)

function Resize-SquarePngBytes([System.Drawing.Bitmap]$src, [int]$cropX, [int]$cropY, [int]$cropSide, [int]$targetSize, [bool]$roundedMask) {
  $dst = New-Object System.Drawing.Bitmap($targetSize, $targetSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  if ($roundedMask) {
    $r = [float]$targetSize * 0.22
    $d = $r * 2
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddArc(0, 0, $d, $d, 180, 90)
    $path.AddArc($targetSize - $d, 0, $d, $d, 270, 90)
    $path.AddArc($targetSize - $d, $targetSize - $d, $d, $d, 0, 90)
    $path.AddArc(0, $targetSize - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    $g.SetClip($path)
    $path.Dispose()
  }

  $srcRect = New-Object System.Drawing.Rectangle($cropX, $cropY, $cropSide, $cropSide)
  $dstRect = New-Object System.Drawing.Rectangle(0, 0, $targetSize, $targetSize)
  $g.DrawImage($src, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()

  $ms = New-Object System.IO.MemoryStream
  $dst.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $dst.Dispose()
  [byte[]]$outBytes = $ms.ToArray()
  $ms.Dispose()
  return ,$outBytes
}

[byte[]]$p1024 = Resize-SquarePngBytes $srcBmp $sx $sy $side 1024 $true
[System.IO.File]::WriteAllBytes((Join-Path $assetsDir "logo.png"), $p1024)

[byte[]]$p512 = Resize-SquarePngBytes $srcBmp $sx $sy $side 512 $true
[System.IO.File]::WriteAllBytes((Join-Path $assetsDir "icon.png"), $p512)
[System.IO.File]::WriteAllBytes((Join-Path $staticDir "logo.png"), $p512)

[byte[]]$p192 = Resize-SquarePngBytes $srcBmp $sx $sy $side 192 $true
[System.IO.File]::WriteAllBytes((Join-Path $staticDir "icon-192.png"), $p192)

[byte[]]$p32 = Resize-SquarePngBytes $srcBmp $sx $sy $side 32 $true
[System.IO.File]::WriteAllBytes((Join-Path $staticDir "favicon-32.png"), $p32)

# Build valid multi-resolution PNG-compressed Windows ICO
$icoSizes = @(16, 24, 32, 48, 64, 128, 256)
$icoStream = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($icoStream)
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$icoSizes.Count)

$entries = @()
$offset = 6 + (16 * $icoSizes.Count)
foreach ($sz in $icoSizes) {
  [byte[]]$bytes = Resize-SquarePngBytes $srcBmp $sx $sy $side $sz $true
  $entries += @{ size = $sz; data = $bytes }
  $w = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
  $h = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
  $bw.Write($w)
  $bw.Write($h)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $bytes.Length
}
foreach ($e in $entries) {
  [byte[]]$rawBytes = $e.data
  $bw.Write($rawBytes, 0, $rawBytes.Length)
}
$bw.Flush()
$icoPath = Join-Path $assetsDir "icon.ico"
[System.IO.File]::WriteAllBytes($icoPath, $icoStream.ToArray())
$bw.Dispose()
$icoStream.Dispose()
$srcBmp.Dispose()

Write-Output "[Icons] Generated assets/logo.png (1024), assets/icon.png (512), static/logo.png (512), static/icon-192.png (192), static/favicon-32.png (32)"
Write-Output "[Icons] Built multi-res Windows ICO: $icoPath ($((Get-Item $icoPath).Length) bytes)"
