$ErrorActionPreference='Stop'
$root=Split-Path -Parent $MyInvocation.MyCommand.Path
$venv=Join-Path $root '.venv'
$python=Join-Path $venv 'Scripts\python.exe'

# No dependemos del alias `python` de Microsoft Store.
$pythonCandidates=@(
  'C:\Users\USUARIO\anaconda3\envs\asistente_audacia\python.exe',
  'C:\Users\USUARIO\anaconda3\python.exe',
  'C:\Users\USUARIO\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
)
$basePython=$pythonCandidates|Where-Object{Test-Path $_}|Select-Object -First 1
if(-not $basePython){throw 'No se encontró Python 3.10 o superior. Instala Python o Anaconda y vuelve a intentarlo.'}

if(-not(Test-Path $python)){
  Write-Host 'Preparando el motor de inteligencia artificial (solo la primera vez)...'
  & $basePython -m venv $venv
  & $python -m pip install --upgrade pip
  & $python -m pip install -r (Join-Path $root 'requirements.txt')
}

$nodeDir='C:\Users\USUARIO\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin'
$pnpm='C:\Users\USUARIO\.cache\codex-runtimes\codex-primary-runtime\dependencies\bin\fallback\pnpm.cmd'
if(-not(Test-Path (Join-Path $nodeDir 'node.exe'))){throw 'No se encontró Node.js.'}
if(-not(Test-Path $pnpm)){throw 'No se encontró el gestor de la interfaz web.'}
$env:PATH="$nodeDir;$env:PATH"

if(-not(Test-Path (Join-Path $root 'node_modules'))){
  Write-Host 'Preparando la interfaz visual...'
  Push-Location $root
  try{& $pnpm install}finally{Pop-Location}
}

$backend=Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','backend.app:app','--host','127.0.0.1','--port','8000','--reload') -WorkingDirectory $root -WindowStyle Hidden -PassThru
try{
  Write-Host 'El Espejo Oraculo estara disponible en http://127.0.0.1:5173'
  Push-Location $root
  & $pnpm run dev
}finally{
  Pop-Location
  Stop-Process -Id $backend.Id -ErrorAction SilentlyContinue
}
