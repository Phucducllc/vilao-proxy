#!/usr/bin/env node
// ============================================================================
//  Interactive Setup for Vilao Proxy Gateway
//  Run: node scripts/setup.js
// ============================================================================

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const CONFIG_PATH = path.join(__dirname, '..', 'config.json');
const CLAUDE_SETTINGS_PATHS = {
  win32: path.join(process.env.USERPROFILE || '', '.claude', 'settings.json'),
  darwin: path.join(process.env.HOME || '', '.claude', 'settings.json'),
  linux: path.join(process.env.HOME || '', '.claude', 'settings.json')
};

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(resolve => rl.question(q, resolve));

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════╗');
  console.log('║     Vilao Proxy Gateway — Initial Setup      ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log('');

  // 1. API Key
  const apiKey = await ask('🔑 Vilao API Key (sk-...): ');
  if (!apiKey.startsWith('sk-')) {
    console.log('⚠ Warning: Key does not start with "sk-"');
  }

  // 2. API Host
  const apiHost = (await ask('🌐 API Host [api.vilao.ai]: ')) || 'api.vilao.ai';

  // 3. Port
  const portStr = await ask('🔌 Local proxy port [8787]: ');
  const port = parseInt(portStr) || 8787;

  // 4. Mode
  const mode = (await ask('🔀 Routing mode (direct/headroom) [direct]: ')) || 'direct';

  // 5. Models
  console.log('');
  console.log('📦 Enter your model IDs (one per line, empty line to finish):');
  console.log('   Format: provider/model-name (e.g., occ/claude-sonnet-4-6)');
  const models = [];
  while (true) {
    const model = await ask(`   Model ${models.length + 1}: `);
    if (!model.trim()) break;
    models.push(model.trim());
  }

  if (models.length === 0) {
    console.log('⚠ No models entered. You can add them later in config.json');
  }

  // 6. Build modelOverrides
  const modelOverrides = {};
  for (const m of models) {
    const parts = m.split('/');
    const baseName = parts[parts.length - 1];
    modelOverrides[baseName] = m;
  }

  // Build config
  const config = {
    apiKey,
    apiHost,
    port,
    mode,
    headroom: { host: '127.0.0.1', port: 8786 },
    models,
    modelOverrides,
    fallbackModels: [],
    sanitizePatterns: []
  };

  // Write config
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  console.log(`\n✅ Config saved to: ${CONFIG_PATH}`);

  // 7. Offer to patch Claude Code settings
  const patchClaude = await ask('\n🔧 Patch Claude Code settings.json? (y/n) [y]: ');
  if (patchClaude.toLowerCase() !== 'n') {
    const settingsPath = CLAUDE_SETTINGS_PATHS[process.platform];
    try {
      let settings = {};
      if (fs.existsSync(settingsPath)) {
        settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      }

      // Set env vars
      settings.env = settings.env || {};
      settings.env.ANTHROPIC_BASE_URL = `http://localhost:${port}`;
      settings.env.ANTHROPIC_AUTH_TOKEN = apiKey;

      // Set model overrides
      settings.modelOverrides = modelOverrides;

      fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
      console.log(`✅ Claude Code settings patched: ${settingsPath}`);
      console.log(`   ANTHROPIC_BASE_URL = http://localhost:${port}`);
    } catch (e) {
      console.error(`✗ Could not patch: ${e.message}`);
      console.log('  You can manually set these in ~/.claude/settings.json:');
      console.log(`    "env": { "ANTHROPIC_BASE_URL": "http://localhost:${port}" }`);
    }
  }

  // 8. Offer to set system env var
  if (process.platform === 'win32') {
    const setEnv = await ask('\n🖥  Set ANTHROPIC_BASE_URL as system env var? (y/n) [n]: ');
    if (setEnv.toLowerCase() === 'y') {
      const { execSync } = require('child_process');
      try {
        execSync(`setx ANTHROPIC_BASE_URL "http://localhost:${port}"`, { stdio: 'pipe' });
        console.log('✅ System environment variable set (requires new terminal)');
      } catch (e) {
        console.error(`✗ Failed: ${e.message}`);
      }
    }
  }

  console.log('\n' + '─'.repeat(48));
  console.log('');
  console.log('  🚀 Setup complete! Start the proxy with:');
  console.log('');
  console.log('     node gateway.js');
  console.log('');
  console.log('  Or install as a service:');
  console.log('');
  console.log('     node scripts/install-service.js');
  console.log('');

  rl.close();
}

main().catch(e => { console.error(e); rl.close(); process.exit(1); });
