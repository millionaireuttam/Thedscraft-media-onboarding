# Adds Theascraft Media Tracking to Windows startup (runs hidden at login).
$startup = [Environment]::GetFolderPath("Startup")
$link = Join-Path $startup "Theascraft Media Tracking.lnk"
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath = "$env:WINDIR\System32\wscript.exe"
$s.Arguments = "`"$PSScriptRoot\start-app-hidden.vbs`""
$s.WorkingDirectory = $PSScriptRoot
$s.Save()
Write-Host "Auto-start installed: $link"
Start-Process "$env:WINDIR\System32\wscript.exe" -ArgumentList "`"$PSScriptRoot\start-app-hidden.vbs`""
Write-Host "Server starting at http://localhost:3000"
