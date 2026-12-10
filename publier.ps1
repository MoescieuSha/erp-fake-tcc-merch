# Publie le tableau de bord : ETL -> JSON -> commit -> push.
# Cloudflare (Workers Builds) deploie automatiquement chaque push sur la branche main.
#
# Usage : .\publier.ps1                 (dossier d'extraction le plus recent)
#         .\publier.ps1 <dossier>       (un dossier d'extraction precis)
param([string]$Extraction)

$ici = $PSScriptRoot
$etl = Join-Path $ici "..\donnees\etl"
$env:PYTHONIOENCODING = "utf-8"

Write-Host "1/3 ETL : exports Odoo -> entrepot" -ForegroundColor Cyan
if ($Extraction) { python -I (Join-Path $etl "etl.py") $Extraction } else { python -I (Join-Path $etl "etl.py") }
if ($LASTEXITCODE -ne 0) { Write-Host "ETL en echec : rien n'est publie." -ForegroundColor Red; exit 1 }

Write-Host "`n2/3 Export des vues de restitution -> public/donnees.json" -ForegroundColor Cyan
python -I (Join-Path $etl "exporter_json.py")
if ($LASTEXITCODE -ne 0) { Write-Host "Export JSON en echec : rien n'est publie." -ForegroundColor Red; exit 1 }

Write-Host "`n3/3 Commit et push" -ForegroundColor Cyan
git -C $ici add -A
git -C $ici diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Host "Aucun changement depuis la derniere publication : rien a pousser."; exit 0 }

$donnees = Get-Content (Join-Path $ici "public\donnees.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$date = $donnees.fraicheur[0].date_extraction
git -C $ici commit -m "Publication des chiffres au $date"
if ($LASTEXITCODE -ne 0) { exit 1 }
git -C $ici push -u origin HEAD
if ($LASTEXITCODE -ne 0) { Write-Host "Push en echec : le commit est fait localement, relancer 'git push'." -ForegroundColor Red; exit 1 }
Write-Host "Pousse. Cloudflare deploie la nouvelle version dans la minute." -ForegroundColor Green
