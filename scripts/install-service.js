#!/usr/bin/env node
// ============================================================================
//  Install Vilao Proxy as a Windows Startup Task / macOS LaunchAgent
//  Run: node scripts/install-service.js
// ============================================================================

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const GATEWAY_PATH = path.join(__dirname, '..', 'gateway.js');

function installWindows() {
  const taskName = 'VilaoProxyGateway';
  const nodePath = process.execPath;

  // Create a VBS wrapper to run hidden (no console window)
  const vbsPath = path.join(__dirname, '..', 'start-hidden.vbs');
  const vbsContent = `Set WshShell = CreateObject("WScript.Shell")
WshShell.Run "cmd /c ""${nodePath}"" ""${GATEWAY_PATH}""""", 0, False
`;
  fs.writeFileSync(vbsPath, vbsContent);

  try {
    // Remove existing task if any
    try { execSync(`schtasks /Delete /TN "${taskName}" /F`, { stdio: 'pipe' }); } catch {}

    // Create scheduled task to run at logon
    execSync(
      `schtasks /Create /TN "${taskName}" /TR "wscript.exe \\"${vbsPath}\\"" /SC ONLOGON /RL HIGHEST /F`,
      { stdio: 'pipe' }
    );

    console.log(`✅ Windows Scheduled Task created: ${taskName}`);
    console.log(`   Runs at: Every logon`);
    console.log(`   Script:  ${vbsPath}`);
    console.log('');

    // Also start it now
    const startNow = true;
    if (startNow) {
      try {
        execSync(`schtasks /Run /TN "${taskName}"`, { stdio: 'pipe' });
        console.log('✅ Proxy started now via scheduled task');
      } catch (e) {
        console.log(`⚠ Could not start immediately: ${e.message}`);
        console.log('  Start manually: node gateway.js');
      }
    }
  } catch (e) {
    console.error(`✗ Failed to create task: ${e.message}`);
    console.log('');
    console.log('Alternative: Add to Startup folder manually:');
    console.log(`  1. Press Win+R, type: shell:startup`);
    console.log(`  2. Create shortcut to: ${vbsPath}`);
  }
}

function installMac() {
  const plistName = 'com.canamax.vilao-proxy';
  const plistPath = path.join(process.env.HOME, 'Library', 'LaunchAgents', `${plistName}.plist`);
  const logPath = path.join(process.env.HOME, 'Library', 'Logs', 'vilao-proxy.log');

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${plistName}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${process.execPath}</string>
    <string>${GATEWAY_PATH}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${logPath}</string>
  <key>StandardErrorPath</key>
  <string>${logPath}</string>
</dict>
</plist>`;

  try {
    fs.mkdirSync(path.dirname(plistPath), { recursive: true });
    fs.writeFileSync(plistPath, plist);

    try { execSync(`launchctl unload "${plistPath}"`, { stdio: 'pipe' }); } catch {}
    execSync(`launchctl load "${plistPath}"`);

    console.log(`✅ macOS LaunchAgent installed: ${plistName}`);
    console.log(`   Plist:  ${plistPath}`);
    console.log(`   Log:    ${logPath}`);
    console.log('');
    console.log('  To uninstall:');
    console.log(`    launchctl unload "${plistPath}"`);
    console.log(`    rm "${plistPath}"`);
  } catch (e) {
    console.error(`✗ Failed: ${e.message}`);
  }
}

function installLinux() {
  const serviceName = 'vilao-proxy';
  const serviceDir = path.join(process.env.HOME, '.config', 'systemd', 'user');
  const servicePath = path.join(serviceDir, `${serviceName}.service`);

  const unit = `[Unit]
Description=Vilao Proxy Gateway
After=network.target

[Service]
Type=simple
ExecStart=${process.execPath} ${GATEWAY_PATH}
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
`;

  try {
    fs.mkdirSync(serviceDir, { recursive: true });
    fs.writeFileSync(servicePath, unit);

    execSync('systemctl --user daemon-reload');
    execSync(`systemctl --user enable ${serviceName}`);
    execSync(`systemctl --user start ${serviceName}`);

    console.log(`✅ systemd user service installed: ${serviceName}`);
    console.log(`   Unit:   ${servicePath}`);
    console.log('');
    console.log('  Commands:');
    console.log(`    systemctl --user status ${serviceName}`);
    console.log(`    systemctl --user stop ${serviceName}`);
    console.log(`    journalctl --user -u ${serviceName} -f`);
  } catch (e) {
    console.error(`✗ Failed: ${e.message}`);
  }
}

// ─── Main ───────────────────────────────────────────────────────────────────

console.log('');
console.log('╔══════════════════════════════════════════════╗');
console.log('║   Install Vilao Proxy as Background Service  ║');
console.log('╚══════════════════════════════════════════════╝');
console.log('');

switch (process.platform) {
  case 'win32': installWindows(); break;
  case 'darwin': installMac(); break;
  case 'linux': installLinux(); break;
  default: console.error(`✗ Unsupported platform: ${process.platform}`);
}
