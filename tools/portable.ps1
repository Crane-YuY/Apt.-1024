# Run in PowerShell 7 after npm run package.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$version=(Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw|ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') {throw 'Invalid package version'}
$folder=Join-Path $root 'dist\AI公寓'
$bin=Join-Path $folder '应用\AI公寓.exe'
$electron=(Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).devDependencies.electron
if((Get-Item -LiteralPath $bin).VersionInfo.FileVersion -ne $electron){throw 'Wrong Electron version'}
$application=Join-Path $folder '应用'
if((Get-Content -LiteralPath (Join-Path $application 'resources\app\package.json') -Raw | ConvertFrom-Json).version -ne $version){throw 'Wrong app version'}
$approved=Get-Content -LiteralPath (Join-Path $root 'dist\portable-files.json') -Raw | ConvertFrom-Json -AsHashtable
$files=Get-ChildItem -LiteralPath $folder -Force -Recurse
if(@($files | Where-Object {$_.Attributes -band [IO.FileAttributes]::ReparsePoint -or $_.Name -match '^(\.git|数据|任务接入|node_modules|窗口.json|任务来源.json|\.env.*|0[123]_.+\.png)$|\.(log|db|jsonl|sqlite|pem|key|lnk|tmp)$'}).Count){throw 'Unexpected file in the release folder'}
if(@($files|Where-Object {$_.Extension -eq '.glb' -or ($_.Extension -eq '.bin' -and $_.Name -notin 'snapshot_blob.bin','v8_context_snapshot.bin')}).Count){throw 'Unprotected model data'}
$runtimeFiles=@($files | Where-Object {-not $_.PSIsContainer})
if($runtimeFiles.Count -ne $approved.Count){throw 'Unexpected release file count'}
foreach($f in $runtimeFiles){
 $key=[IO.Path]::GetRelativePath($application,$f.FullName).Replace('\','/')
 if($approved[$key] -ne (Get-FileHash -LiteralPath $f.FullName).Hash){throw 'Package differs from clean build'}
}
$assets=Join-Path $folder '应用\resources\app\assets'
$models=Get-ChildItem -LiteralPath $assets -File -Force -Recurse
if($models.Count -ne 32){throw 'Incomplete models'}
foreach($model in $models){
 $relative=[IO.Path]::GetRelativePath($assets,$model.FullName)
 if($relative -cnotmatch '^[a-zA-Z0-9_-]+\\(room|close)\.(bin|glb)\.enc$'){throw 'Invalid model path'}
 $source=Join-Path $root 'assets' $relative
 if((Get-FileHash -LiteralPath $model.FullName).Hash -ne (Get-FileHash -LiteralPath $source).Hash){throw 'Mismatched model data'}
}
if(@($files|Where-Object FullName -match '\\avatars\\\d\.png$').Count -ne 8){throw 'Incomplete avatars'}
foreach($f in 'LICENSE','ASSETS-LICENSE.md','THIRD_PARTY_NOTICES.md','使用说明.txt'){
 Copy-Item -LiteralPath (Join-Path $root $f) -Destination $folder
}
$name="AI-Apartment-$version-win-x64.zip"
$zip=Join-Path $root "dist\$name"
if(Test-Path -LiteralPath $zip){throw 'Archive exists. Move it to your release folder before rebuilding.'}
[IO.Compression.ZipFile]::CreateFromDirectory($folder,$zip,[IO.Compression.CompressionLevel]::Optimal,$true)
$hash=(Get-FileHash -LiteralPath $zip).Hash.ToLowerInvariant()
[IO.File]::WriteAllText((Join-Path $root 'dist\SHA256SUMS.txt'),"$hash  $name"+[char]10)
Write-Output "$name verified"
