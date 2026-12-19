# Orbit 3.23 | Create an Autodesk ReCap project locally from an Orbit LAS.
# Requires Autodesk ReCap Pro, activated on this Windows PC.
param([string]$LasPath, [string]$DeCapPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
function Select-OrbitInputFile([string]$Title, [string]$Filter) {
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    try {
        $dialog.Title = $Title
        $dialog.Filter = $Filter
        if ($dialog.ShowDialog() -eq 'OK') { return $dialog.FileName }
    } finally { $dialog.Dispose() }
}
try {
    if (-not $LasPath) { $LasPath = Select-OrbitInputFile 'Choose the LAS from Orbit' 'LAS survey (*.las)|*.las' }
    if (-not $LasPath) { return }
    $file = Get-Item -LiteralPath $LasPath
    if ($file.Extension -ne '.las' -or $file.PSIsContainer) { throw 'Choose an LAS file.' }
    if (-not $DeCapPath) {
        $base = Join-Path $env:ProgramFiles 'Autodesk'
        if (Test-Path -LiteralPath $base) {
            $DeCapPath = Get-ChildItem -LiteralPath $base -Filter DeCap.exe -File -Recurse -ErrorAction SilentlyContinue |
                Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
        }
    }
    if (-not $DeCapPath) { $DeCapPath = Select-OrbitInputFile 'Locate DeCap.exe in the Autodesk ReCap installation' 'Autodesk DeCap|DeCap.exe' }
    if (-not $DeCapPath) { return }
    $program = Get-Item -LiteralPath $DeCapPath
    $signature = Get-AuthenticodeSignature -LiteralPath $program.FullName
    if ($program.Name -ne 'DeCap.exe' -or $signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Autodesk') { throw 'Choose the signed Autodesk DeCap.exe from ReCap Pro, or manually import the LAS in ReCap.' }
    $folder = Join-Path $file.DirectoryName ('Orbit ReCap '+(Get-Date -Format 'yyyyMMdd-HHmmss'))
    $null = New-Item -Path $folder -ItemType Directory
    $project = 'Orbit-Survey.rcp'
    & $program.FullName --importWithLicense $folder $project --inputUnitType 2 $file.FullName
    $result = Get-ChildItem -LiteralPath $folder -Filter '*.rcp' -File | Select-Object -First 1
    if ($LASTEXITCODE -ne 0 -or -not $result) { throw 'No RCP was produced. Check ReCap Pro activation, free disk space and the DeCap log. You can also import the LAS manually in ReCap.' }
    [void][System.Windows.Forms.MessageBox]::Show("Project saved in $folder. Keep the entire folder together.", 'Orbit ReCap')
} catch {
    [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Orbit ReCap')
}
