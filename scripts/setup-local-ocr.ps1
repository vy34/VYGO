$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$taskRuntime = Join-Path $taskRoot '.local/ocr-runtime'
New-Item -ItemType Directory -Force (Join-Path $taskRuntime 'tessdata') | Out-Null
python -m pip install --disable-pip-version-check --only-binary=:all: --target $taskRuntime tesserocr==2.12.0 pymupdf==2.1 pillow==13.0.0
if ($LASTEXITCODE -ne 0) { throw 'OCR dependency installation failed' }
foreach ($taskLanguage in @('vie', 'eng')) {
  Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/$taskLanguage.traineddata" -OutFile (Join-Path $taskRuntime "tessdata/$taskLanguage.traineddata") -UseBasicParsing -TimeoutSec 60
}
Write-Output 'Local Vietnamese/English OCR is ready. Documents remain on this machine.'
