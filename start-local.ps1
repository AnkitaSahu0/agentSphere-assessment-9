# Start all 3 AgentSphere services locally (FastAPI :8001, Express :4000, Next.js :3000)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting AgentSphere AI Service (http://127.0.0.1:8001)..." -ForegroundColor Cyan
$ai = Start-Process -FilePath "$root\ai-service\.venv\Scripts\python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8001" `
  -WorkingDirectory "$root\ai-service" -PassThru

Write-Host "Starting AgentSphere Core API (http://localhost:4000)..." -ForegroundColor Cyan
$be = Start-Process -FilePath "node" `
  -ArgumentList "dist/server.js" `
  -WorkingDirectory "$root\backend" -PassThru

Write-Host "Starting AgentSphere Frontend (http://localhost:3000)..." -ForegroundColor Cyan
$fe = Start-Process -FilePath "npm.cmd" `
  -ArgumentList "run", "start" `
  -WorkingDirectory "$root\frontend" -PassThru

Write-Host "`nAll services started! Open http://localhost:3000 (API Docs: http://localhost:4000/api/docs)" -ForegroundColor Green
Write-Host "Press Enter to stop all services..." -ForegroundColor Yellow
[void][System.Console]::ReadLine()

Stop-Process -Id $ai.Id, $be.Id, $fe.Id -Force -ErrorAction SilentlyContinue
Write-Host "Stopped all AgentSphere services."
