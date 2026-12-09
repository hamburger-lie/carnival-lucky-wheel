$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
foreach($component in @('api','mobile','admin')){
    if(!(Test-Path "$component/node_modules")) {
        npm --prefix $component ci
        if($LASTEXITCODE){throw "$component dependency installation failed"}
    }
    npm --prefix $component run build
    if($LASTEXITCODE){throw "$component build failed"}
}
node start.mjs
