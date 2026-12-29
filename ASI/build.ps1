param(
    [Parameter(Mandatory=$true)][string]$Zlib,
    [string]$Gum,
    [string]$Python='python',
    [switch]$Verify
)
$ErrorActionPreference='Stop'
$z=(Resolve-Path -LiteralPath $Zlib).Path
if(!(Test-Path "$z\zlib.h")){throw 'Point -Zlib at the zlib source directory.'}
if(!$Verify){
    if(!$Gum){throw 'Supply -Gum with the path to the GumJS x86 kit.'}
    $g=(Resolve-Path -LiteralPath $Gum).Path
    foreach($part in 'frida-gumjs.h','frida-gumjs.lib'){
        if(!(Test-Path "$g\$part")){throw "Missing $part in $g"}
    }
}
if($env:VSCMD_ARG_TGT_ARCH -and $env:VSCMD_ARG_TGT_ARCH -ne 'x86'){
    throw 'Select the x86 MSVC target.'
}
Get-Command cl.exe,link.exe | Out-Null
& $Python -B "$PSScriptRoot\pack.py"
if($LASTEXITCODE){throw 'Package assembly failed'}
$out="$PSScriptRoot\build"
$kind=if($Verify){'check'}else{'plugin'}
$obj="$out\obj\$kind"
New-Item $obj -ItemType Directory -Force | Out-Null
$flags=@('/nologo','/O2','/MT','/Gy','/utf-8','/D_WIN32_WINNT=0x0601',
    '/D_CRT_SECURE_NO_WARNINGS',"/I$z","/I$out")
$c=@('adler32','crc32','inffast','inflate','inftrees','uncompr','zutil') | ForEach-Object {"$z\$_.c"}
$cpp=@('main','overlay','settings') | ForEach-Object {"$PSScriptRoot\$_.cpp"}
$link=@('/NOLOGO','/MACHINE:X86','/OPT:REF','/OPT:ICF','/INCREMENTAL:NO','/DYNAMICBASE','/NXCOMPAT','/BREPRO')
if($Verify){
    $flags+='/DQR_VERIFY'
    $target="$out\check.exe"
}else{
    $flags+="/I$g"
    $c+="$PSScriptRoot\engine.c"
    $link+=@('/DLL',"/LIBPATH:$g","/IMPLIB:$obj\NFSTRQuickRace.lib")
    $target="$out\Scripts\NFSTRQuickRace.asi"
}
Push-Location $obj
try {
    & cl.exe @flags /c /W0 @c
    if($LASTEXITCODE){throw 'C compilation failed'}
    & cl.exe @flags /c /std:c++17 /EHsc /W3 /fp:strict @cpp
    if($LASTEXITCODE){throw 'C++ compilation failed'}
    $objects=($c+$cpp) | ForEach-Object {[IO.Path]::GetFileNameWithoutExtension($_)+'.obj'} | Sort-Object
    & link.exe @link "/OUT:$target" @objects kernel32.lib user32.lib advapi32.lib bcrypt.lib shell32.lib ole32.lib oleaut32.lib uuid.lib dbghelp.lib gdi32.lib
    if($LASTEXITCODE){throw 'Link failed'}
    Write-Host "Built $target"
} finally {
    Pop-Location
}
