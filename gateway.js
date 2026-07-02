#!/usr/bin/env node
// ============================================================================
//  Vilao Proxy Gateway
//  Local proxy for Claude Code / Claude Desktop with Vilao (or compatible) API
//
//  Features:
//    - Model ID routing with multi-provider prefix support
//    - Embedded prefix encoding (unique model names per provider)
//    - Direct HTTPS or local Headroom forwarding
//    - Request body sanitization
//    - CORS support
//    - Auto API key detection from env / settings / config
//
//  Usage:
//    node gateway.js                  # uses config.json
//    node gateway.js --port 9999      # override port
//    node gateway.js --key sk-xxx     # override API key
// ============================================================================

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

// ─── Configuration Loading ──────────────────────────────────────────────────

const CONFIG_FILE = path.join(__dirname, 'config.json');
const DEFAULTS = {
  apiHost: 'api.vilao.ai',
  port: 8787,
  mode: 'direct',  // 'direct' | 'headroom'
  headroom: { host: '127.0.0.1', port: 8786 },
  models: [],
  modelOverrides: {},
  fallbackModels: [],
  sanitizePatterns: []
};

function loadConfig() {
  let fileConfig = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
      // Strip JSONC comments
      const clean = raw.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      fileConfig = JSON.parse(clean);
    } catch (e) {
      console.error(`⚠ Failed to parse config.json: ${e.message}`);
    }
  }
  return { ...DEFAULTS, ...fileConfig, headroom: { ...DEFAULTS.headroom, ...fileConfig.headroom } };
}

function parseArgs(config) {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--port': case '-p': config.port = parseInt(args[++i]); break;
      case '--key': case '-k': config.apiKey = args[++i]; break;
      case '--host': config.apiHost = args[++i]; break;
      case '--mode': config.mode = args[++i]; break;
      case '--headroom-port': config.headroom.port = parseInt(args[++i]); break;
      case '--help': case '-h':
        console.log(`
Vilao Proxy Gateway

Usage: node gateway.js [options]

Options:
  -p, --port <port>         Local proxy port (default: 8787)
  -k, --key <api-key>       API key (overrides config/env)
  --host <hostname>         API hostname (default: api.vilao.ai)
  --mode <direct|headroom>  Routing mode (default: direct)
  --headroom-port <port>    Headroom port (default: 8786)
  -h, --help                Show this help
`);
        process.exit(0);
    }
  }
  return config;
}

// ─── API Key Resolution ─────────────────────────────────────────────────────

function resolveApiKey(config) {
  // Priority: CLI arg > env var > config file > Claude settings.json
  if (config.apiKey) return config.apiKey;

  if (process.env.VILAO_API_KEY) return process.env.VILAO_API_KEY;
  if (process.env.ANTHROPIC_AUTH_TOKEN) return process.env.ANTHROPIC_AUTH_TOKEN;

  try {
    const home = process.env.USERPROFILE || process.env.HOME;
    const settingsPath = path.join(home, '.claude', 'settings.json');
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (settings.env?.ANTHROPIC_AUTH_TOKEN) return settings.env.ANTHROPIC_AUTH_TOKEN;
  } catch {}

  return null;
}

// ─── Model ID Encoding/Decoding ─────────────────────────────────────────────
// Problem: Claude Code treats models with "/" in their ID as invalid.
// Solution: Encode non-standard prefixes into the model name itself.
//
// Example:
//   "krr/claude-sonnet-4-6"  →  "krr/claude-[krr]-sonnet-4-6"  (unique name)
//   On outbound request, decode it back:
//   "krr/claude-[krr]-sonnet-4-6"  →  "krr/claude-sonnet-4-6"  (original)
//
// Models with standard prefixes (like "occ/") are kept as-is.

const STANDARD_PREFIXES = new Set(['occ', 'cd']);

function encodeModelId(id) {
  const parts = id.split('/');
  if (parts.length > 1) {
    const prefix = parts[parts.length - 2];
    const base = parts[parts.length - 1];
    if (!STANDARD_PREFIXES.has(prefix)) {
      // Inject prefix tag into model name for uniqueness
      for (const family of ['claude-', 'gpt-']) {
        if (base.startsWith(family)) {
          parts[parts.length - 1] = base.replace(family, `${family}[${prefix}]-`);
          return parts.join('/');
        }
      }
    }
  }
  return id;
}

function decodeModelId(encodedModel) {
  // Remove embedded prefix tags: "claude-[krr]-sonnet" → "claude-sonnet"
  return encodedModel
    .replace(/claude-\[[^\]]+\]-/, 'claude-')
    .replace(/gpt-\[[^\]]+\]-/, 'gpt-');
}

// ─── Response Builders ──────────────────────────────────────────────────────

function makeModelsResponse(models) {
  return JSON.stringify({
    object: "list",
    data: models.map(id => ({
      id: encodeModelId(id),
      object: "model",
      created: Math.floor(Date.now() / 1000),
      owned_by: "vilao"
    }))
  });
}

// ─── Sanitization ───────────────────────────────────────────────────────────

function sanitizeBody(body, patterns) {
  let result = body;
  for (const p of patterns) {
    result = result.replace(new RegExp(p.find, 'g'), p.replace);
  }
  return result;
}

// ─── Proxy Logic ────────────────────────────────────────────────────────────

function getTransportAndOptions(config, reqUrl, reqMethod, reqHeaders) {
  let transport, options;

  if (config.mode === 'headroom') {
    transport = http;
    options = {
      hostname: config.headroom.host,
      port: config.headroom.port,
      path: reqUrl,
      method: reqMethod,
      headers: { ...reqHeaders }
    };
  } else {
    transport = https;
    options = {
      hostname: config.apiHost,
      port: 443,
      path: reqUrl,
      method: reqMethod,
      headers: { ...reqHeaders }
    };
  }

  if (!options.headers['x-api-key']) options.headers['x-api-key'] = config._apiKey;
  if (!options.headers['authorization']) options.headers['authorization'] = `Bearer ${config._apiKey}`;
  delete options.headers['host'];
  options.headers['host'] = config.mode === 'headroom'
    ? `${config.headroom.host}:${config.headroom.port}`
    : config.apiHost;

  return { transport, options };
}

function proxyPassthrough(config, clientReq, clientRes) {
  const { transport, options } = getTransportAndOptions(
    config, clientReq.url, clientReq.method, clientReq.headers
  );
  const target = config.mode === 'headroom' ? 'Headroom' : 'Vilao';

  const proxyReq = transport.request(options, (proxyRes) => {
    clientRes.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(clientRes);
    log(`  ← ${target} ${proxyRes.statusCode}`);
  });

  proxyReq.on('error', (err) => {
    log(`  ✗ ${target} ERROR: ${err.message}`, 'error');
    if (!clientRes.headersSent) {
      clientRes.writeHead(502);
      clientRes.end(JSON.stringify({ error: 'Gateway error', message: err.message }));
    }
  });

  clientReq.pipe(proxyReq);
}

function proxyWithBodyRewrite(config, req, res) {
  const chunks = [];
  req.on('data', chunk => chunks.push(chunk));
  req.on('end', () => {
    let bodyString = Buffer.concat(chunks).toString();

    try {
      const json = JSON.parse(bodyString);

      // Decode embedded model ID back to original
      if (json.model && typeof json.model === 'string') {
        const original = json.model;
        json.model = decodeModelId(json.model);
        if (original !== json.model) {
          log(`  → Model rewrite: ${original} → ${json.model}`);
        }
      }

      bodyString = JSON.stringify(json);

      // Apply sanitization patterns
      if (config.sanitizePatterns.length > 0) {
        bodyString = sanitizeBody(bodyString, config.sanitizePatterns);
      }
    } catch (e) {
      log(`  ⚠ JSON parse error: ${e.message}`, 'error');
    }

    const { transport, options } = getTransportAndOptions(
      config, req.url, req.method, req.headers
    );
    options.headers['content-length'] = Buffer.byteLength(bodyString);
    const target = config.mode === 'headroom' ? 'Headroom' : 'Vilao';

    const proxyReq = transport.request(options, (proxyRes) => {
      log(`  ← ${target} ${proxyRes.statusCode}`);
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
    });

    proxyReq.on('error', (err) => {
      log(`  ✗ ${target} ERROR: ${err.message}`, 'error');
      if (!res.headersSent) {
        res.writeHead(502);
        res.end(JSON.stringify({ error: 'Gateway error', message: err.message }));
      }
    });

    proxyReq.write(bodyString);
    proxyReq.end();
  });
}

// ─── Logging ────────────────────────────────────────────────────────────────

function log(msg, level = 'info') {
  const ts = new Date().toISOString().slice(11, 19);
  const prefix = level === 'error' ? '✗' : '';
  console.log(`[${ts}] ${prefix}${msg}`);
}

// ─── Server ─────────────────────────────────────────────────────────────────

function createServer(config) {
  return http.createServer((req, res) => {
    // CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

    log(`${req.method} ${req.url}`);

    // GET /v1/models — return embedded model list
    if (req.url.startsWith('/v1/models') && req.method === 'GET') {
      const body = makeModelsResponse(config.models);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      });
      res.end(body);
      log(`  → Returned ${config.models.length} models`);
      return;
    }

    // HEAD / — health check (Claude Code uses this)
    if (req.method === 'HEAD' && req.url === '/') {
      res.writeHead(200);
      res.end();
      return;
    }

    // POST /v1/messages — rewrite model ID then forward
    if (req.url.startsWith('/v1/messages') && req.method === 'POST') {
      proxyWithBodyRewrite(config, req, res);
      return;
    }

    // Everything else — passthrough
    proxyPassthrough(config, req, res);
  });
}

// ─── Main ───────────────────────────────────────────────────────────────────

function main() {
  let config = loadConfig();
  config = parseArgs(config);

  const apiKey = resolveApiKey(config);
  if (!apiKey) {
    console.error('✗ No API key found!');
    console.error('  Set it via one of:');
    console.error('  1. config.json → "apiKey": "sk-..."');
    console.error('  2. Environment variable VILAO_API_KEY');
    console.error('  3. CLI flag: --key sk-...');
    process.exit(1);
  }
  config._apiKey = apiKey;

  if (config.models.length === 0) {
    console.warn('⚠ No models configured in config.json. Clients may see an empty model list.');
  }

  const server = createServer(config);

  server.listen(config.port, '127.0.0.1', () => {
    const modeLabel = config.mode === 'headroom'
      ? `Headroom http://${config.headroom.host}:${config.headroom.port}`
      : `Direct HTTPS → ${config.apiHost}`;

    console.log('');
    console.log('╔══════════════════════════════════════════════╗');
    console.log('║         Vilao Proxy Gateway  v1.0.0         ║');
    console.log('╚══════════════════════════════════════════════╝');
    console.log('');
    console.log(`  Proxy:    http://localhost:${config.port}`);
    console.log(`  Target:   ${modeLabel}`);
    console.log(`  Models:   ${config.models.length} configured`);
    console.log(`  API Key:  ${apiKey.substring(0, 12)}...`);
    console.log('');
    console.log('  Press Ctrl+C to stop');
    console.log('');
  });

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.log('\n  Shutting down...');
    server.close(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    server.close(() => process.exit(0));
  });
}

main();
