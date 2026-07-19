$r = "d:\[05] Projects\[05]RTI-Tool"
$rl = $r -replace '\[', '`[' -replace '\]', '`]'

function MoveFile($src, $dst) {
    if (Test-Path -LiteralPath $src) {
        Move-Item -LiteralPath $src -Destination $dst -Force
        Write-Host "  Moved: $src -> $dst"
    } else {
        Write-Host "  SKIP (not found): $src"
    }
}

# Create new directories
New-Item -ItemType Directory -Force -LiteralPath "$r\backend"  | Out-Null
New-Item -ItemType Directory -Force -LiteralPath "$r\frontend" | Out-Null
New-Item -ItemType Directory -Force -LiteralPath "$r\docs"     | Out-Null
New-Item -ItemType Directory -Force -LiteralPath "$r\tests"    | Out-Null
Write-Host "Directories created."

# Move backend files
MoveFile "$r\server.js"           "$r\backend\server.js"
MoveFile "$r\scraper.js"          "$r\backend\scraper.js"
MoveFile "$r\captcha-solver.js"   "$r\backend\captcha-solver.js"
MoveFile "$r\report-generator.js" "$r\backend\report-generator.js"
MoveFile "$r\cli.js"              "$r\backend\cli.js"
MoveFile "$r\eng.traineddata"     "$r\backend\eng.traineddata"

# Move frontend files (public/ -> frontend/)
MoveFile "$r\public\index.html"   "$r\frontend\index.html"
MoveFile "$r\public\styles.css"   "$r\frontend\styles.css"
MoveFile "$r\public\app.js"       "$r\frontend\app.js"
if (Test-Path -LiteralPath "$r\public") {
    Remove-Item -LiteralPath "$r\public" -Recurse -Force
    Write-Host "  Removed: public/"
}

# Move docs
MoveFile "$r\DOCUMENTATION.md"   "$r\docs\DOCUMENTATION.md"

# Move test/debug files
MoveFile "$r\test-selectors.js"   "$r\tests\test-selectors.js"
MoveFile "$r\page.html"           "$r\tests\page.html"

# Clean up the script itself
MoveFile "$r\reorganize.ps1"      "$r\tests\reorganize.ps1"

Write-Host ""
Write-Host "Done! Final root structure:"
Get-ChildItem -LiteralPath $r | Select-Object Name, @{N='Type';E={if($_.PSIsContainer){'[DIR]'}else{'file'}}}
