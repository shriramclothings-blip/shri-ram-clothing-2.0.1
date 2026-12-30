# Reproducible zero-Gradle build script for Shri Ram Clothings YouPI Observer APK
# Uses installed Android SDK 34 (aapt2, d8, zipalign, apksigner) + JDK 17 (javac, keytool)
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$BuildTools = Join-Path $Sdk "build-tools\34.0.0"
$AndroidJar = Join-Path $Sdk "platforms\android-34\android.jar"

$Aapt2 = Join-Path $BuildTools "aapt2.exe"
$D8 = Join-Path $BuildTools "d8.bat"
$ZipAlign = Join-Path $BuildTools "zipalign.exe"
$ApkSigner = Join-Path $BuildTools "apksigner.bat"

$MainDir = Join-Path $Root "app\src\main"
$ResDir = Join-Path $MainDir "res"
$Manifest = Join-Path $MainDir "AndroidManifest.xml"
$JavaSrcDir = Join-Path $MainDir "java"

$BuildDir = Join-Path $Root "build"
$DistDir = Join-Path $Root "dist"
if (Test-Path $BuildDir) { Remove-Item $BuildDir -Recurse -Force }
New-Item -ItemType Directory -Path "$BuildDir\compiled-res", "$BuildDir\gen", "$BuildDir\classes", "$BuildDir\dex", $DistDir -Force | Out-Null

# 1. Generate release signing keystore once (never overwrite if exists)
$Keystore = Join-Path $Root "sr-youpi-observer-release.jks"
$StorePass = "ShriRamYoupi2026!"
if (-not (Test-Path $Keystore)) {
    Write-Host "[1/6] Generating signing keystore..."
    keytool -genkeypair -v `
        -keystore $Keystore `
        -alias sryoupi `
        -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass $StorePass -keypass $StorePass `
        -dname "CN=Shri Ram Clothings, OU=Payments, O=Shri Ram Clothings, L=Bharuch, S=Gujarat, C=IN"
    if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

# 2. Compile resources with aapt2
Write-Host "[2/6] Compiling Android resources..."
& $Aapt2 compile --dir $ResDir -o "$BuildDir\compiled-res\res.zip"
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

# 3. Link resources & generate R.java + base APK
Write-Host "[3/6] Linking resources & manifest..."
& $Aapt2 link `
    -I $AndroidJar `
    --manifest $Manifest `
    --java "$BuildDir\gen" `
    -o "$BuildDir\base.apk" `
    "$BuildDir\compiled-res\res.zip" `
    --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

# 4. Compile Java sources (including generated R.java)
Write-Host "[4/6] Compiling Java sources..."
$JavaFiles = Get-ChildItem -Path $JavaSrcDir, "$BuildDir\gen" -Recurse -Filter "*.java" | ForEach-Object { $_.FullName }
& javac --release 11 -encoding UTF-8 -cp $AndroidJar -d "$BuildDir\classes" @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

# 5. Convert bytecode to Dalvik DEX
Write-Host "[5/6] Dexing bytecode with d8..."
$ClassFiles = Get-ChildItem -Path "$BuildDir\classes" -Recurse -Filter "*.class" | ForEach-Object { $_.FullName }
& $D8 --lib $AndroidJar --min-api 26 --output "$BuildDir\dex" @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

# Package classes.dex into base APK
Write-Host "[6/6] Packaging, zipaligning, and signing APK..."
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Zip = [System.IO.Compression.ZipFile]::Open("$BuildDir\base.apk", [System.IO.Compression.ZipArchiveMode]::Update)
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Zip, "$BuildDir\dex\classes.dex", "classes.dex", [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
$Zip.Dispose()

$AlignedApk = "$BuildDir\aligned.apk"
& $ZipAlign -f 4 "$BuildDir\base.apk" $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

$FinalApk = Join-Path $DistDir "shriram-youpi-observer.apk"
& $ApkSigner sign `
    --ks $Keystore `
    --ks-key-alias sryoupi `
    --ks-pass "pass:$StorePass" `
    --key-pass "pass:$StorePass" `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --out $FinalApk `
    $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

& $ApkSigner verify --print-certs $FinalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

$Sha256 = (Get-FileHash $FinalApk -Algorithm SHA256).Hash.ToLower()
Set-Content -Path "$FinalApk.sha256" -Value "$Sha256  shriram-youpi-observer.apk"

# Copy into backend/public/downloads so Admin Panel serves it directly
$DownloadsDir = Join-Path (Split-Path -Parent $Root) "backend\public\downloads"
New-Item -ItemType Directory -Path $DownloadsDir -Force | Out-Null
Copy-Item $FinalApk (Join-Path $DownloadsDir "shriram-youpi-observer.apk") -Force

Write-Host ""
Write-Host "BUILD SUCCESSFUL!"
Write-Host "APK:    $FinalApk"
Write-Host "Size:   $([math]::Round((Get-Item $FinalApk).Length / 1KB, 1)) KB"
Write-Host "SHA256: $Sha256"
