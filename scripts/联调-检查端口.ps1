# 联调前看一眼：应有 3000(API)、8088(H5)、可选 5174(admin)；3000 只能有一个进程
$ports = 3000, 8088, 5174
$labels = @{ 3000 = "API"; 8088 = "H5静态站"; 5174 = "管理端(可选)" }
foreach ($p in $ports) {
  $conns = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
  if (-not $conns) {
    Write-Host "[$p] $($labels[$p]) — 未启动" -ForegroundColor Yellow
    continue
  }
  $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
  if ($p -eq 3000 -and $pids.Count -gt 1) {
    Write-Host "[$p] $($labels[$p]) — 警告：${p} 上有多个进程 $($pids -join ', ')，请只保留一个 API" -ForegroundColor Red
  } else {
    Write-Host "[$p] $($labels[$p]) — 运行中 PID $($pids -join ', ')" -ForegroundColor Green
  }
}