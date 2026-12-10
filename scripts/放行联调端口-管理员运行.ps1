# 右键「使用 PowerShell 运行」或以管理员身份执行，手机才能访问本机 3000/5174/8088
$ports = 3000, 5174, 8088
foreach ($port in $ports) {
  $name = "Carnival-Dev-$port"
  if (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue) {
    Write-Host "已存在: $name"
    continue
  }
  New-NetFirewallRule -DisplayName $name -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Any
  Write-Host "已放行 TCP $port"
}
Write-Host "完成。请用手机打开 docs/同事测试外链.md 里对应 IP 的链接（勿用 VPN 的 192.168.55.x）。"