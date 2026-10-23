try {
# Requires an administrator PowerShell. Allows only the local subnet to this app's preview services.
$ErrorActionPreference = 'Stop'
$rules = @(
    @{Name='Cinewave-Expo-LAN'; DisplayName='Cinewave Expo local preview'; Program='C:\Program Files\nodejs\node.exe'; LocalPort=8081},
    @{Name='Cinewave-Backend-LAN'; DisplayName='Cinewave movie metadata local preview'; Program='C:\Users\aliad\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'; LocalPort=8000}
)
foreach ($rule in $rules) {
    if (!(Get-NetFirewallRule -Name $rule.Name -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule @rule -Direction Inbound -Action Allow -Protocol TCP -RemoteAddress LocalSubnet -Profile Private,Public
    }
}

'Success: Cinewave local preview rules enabled.' | Set-Content -LiteralPath 'C:\Users\aliad\Documents\Codex\2026-10-21\i\work\firewall-result.txt'
} catch { $_.Exception.Message | Set-Content -LiteralPath 'C:\Users\aliad\Documents\Codex\2026-10-21\i\work\firewall-result.txt'; exit 1 }