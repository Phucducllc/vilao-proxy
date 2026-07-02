# Vilao Proxy Gateway

Local proxy gateway cho **Claude Code** / **Claude Desktop** khi sử dụng [Vilao API](https://vilao.ai) hoặc các OpenAI-compatible API gateway.

## ✨ Tính năng

- **Model ID Routing** — Tự động encode/decode model ID với multi-provider prefix
- **Direct HTTPS hoặc Headroom** — Chọn routing mode phù hợp
- **Request Sanitization** — Lọc từ khóa nhạy cảm trước khi gửi đến provider
- **CORS Support** — Hoạt động với mọi client
- **Auto API Key Detection** — Đọc key từ config, env var, hoặc Claude settings
- **Cross-platform Service** — Cài làm service trên Windows/macOS/Linux
- **Zero Dependencies** — Chỉ cần Node.js, không cần `npm install`

## 🚀 Cài đặt nhanh

```bash
# Clone repo
git clone https://github.com/Phucducllc/vilao-proxy.git
cd vilao-proxy

# Chạy setup wizard (tạo config.json + patch Claude Code settings)
node scripts/setup.js

# Khởi động proxy
node gateway.js
```

## ⚙️ Cấu hình

### Tự động (khuyến nghị)

```bash
node scripts/setup.js
```

Setup wizard sẽ hỏi bạn API key, models, port... rồi tự tạo `config.json`.

### Thủ công

Copy file mẫu và chỉnh sửa:

```bash
cp config.example.jsonc config.json
# Sửa config.json theo nhu cầu
```

### Cấu trúc `config.json`

```jsonc
{
  "apiKey": "sk-your-api-key",      // Vilao API key
  "apiHost": "api.vilao.ai",         // API hostname
  "port": 8787,                      // Local proxy port
  "mode": "direct",                  // "direct" hoặc "headroom"

  // Danh sách model (lấy từ Vilao Dashboard)
  "models": [
    "occ/claude-sonnet-4-6",
    "occ/claude-opus-4-8",
    "krr/claude-sonnet-4-6",         // Provider khác
    "cd/gpt-5.4"                     // GPT model
  ],

  // Map model name → prefixed ID cho Claude Code
  "modelOverrides": {
    "claude-sonnet-4-6": "occ/claude-sonnet-4-6",
    "claude-opus-4-8": "occ/claude-opus-4-8"
  },

  // Fallback models
  "fallbackModels": ["krr/claude-sonnet-4-6"],

  // Sanitize patterns (optional)
  "sanitizePatterns": [
    { "find": "sensitive_word", "replace": "s_nsitive_w_rd" }
  ]
}
```

## 📡 Cách hoạt động

```
Claude Code (VS Code)          Vilao Proxy (:8787)           Vilao API
─────────────────────          ──────────────────           ──────────
                               
  GET /v1/models    ────────►  Return embedded              
                               model list                   
                                                            
  POST /v1/messages ────────►  1. Decode model ID           
  model: "krr/                 2. Sanitize body    ──────►  Forward
   claude-[krr]-               3. Forward HTTPS             request
   sonnet-4-6"                    model: "krr/              
                                  claude-sonnet-4-6"        
                    ◄────────                     ◄──────── Response
```

### Model ID Encoding

Vấn đề: Claude Code không hỗ trợ tốt model ID có nhiều `/`. Giải pháp: encode prefix vào tên model:

| Vilao Model ID | Encoded (hiện trong Claude) |
|---|---|
| `occ/claude-sonnet-4-6` | `occ/claude-sonnet-4-6` (giữ nguyên) |
| `krr/claude-sonnet-4-6` | `krr/claude-[krr]-sonnet-4-6` |
| `hoho/cv/claude-opus-4.8` | `hoho/cv/claude-[cv]-opus-4.8` |

## 🖥 CLI Options

```bash
node gateway.js [options]

  -p, --port <port>           Local port (default: 8787)
  -k, --key <api-key>         API key
  --host <hostname>           API host (default: api.vilao.ai)
  --mode <direct|headroom>    Routing mode (default: direct)
  --headroom-port <port>      Headroom port (default: 8786)
  -h, --help                  Help
```

## 🔄 Chạy tự động khi khởi động

```bash
node scripts/install-service.js
```

| OS | Phương thức |
|---|---|
| Windows | Scheduled Task (chạy ẩn) |
| macOS | LaunchAgent (KeepAlive) |
| Linux | systemd user service |

## 🔧 Claude Code / VS Code Setup

Sau khi chạy `setup.js`, file `~/.claude/settings.json` sẽ được cập nhật:

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "http://localhost:8787",
    "ANTHROPIC_AUTH_TOKEN": "sk-your-key"
  },
  "modelOverrides": {
    "claude-sonnet-4-6": "occ/claude-sonnet-4-6"
  }
}
```

Hoặc set environment variable:

```bash
# Windows
setx ANTHROPIC_BASE_URL "http://localhost:8787"

# macOS/Linux
export ANTHROPIC_BASE_URL="http://localhost:8787"
```

## 📋 API Key Priority

Key được tìm theo thứ tự (dùng cái đầu tiên tìm thấy):

1. CLI flag: `--key sk-...`
2. Environment: `VILAO_API_KEY`
3. Environment: `ANTHROPIC_AUTH_TOKEN`
4. File: `config.json` → `apiKey`
5. File: `~/.claude/settings.json` → `env.ANTHROPIC_AUTH_TOKEN`

## 📁 Cấu trúc dự án

```
vilao-proxy/
├── gateway.js              # Main proxy server
├── config.json             # Your config (gitignored)
├── config.example.jsonc    # Example config with comments
├── package.json
├── .gitignore
├── README.md
└── scripts/
    ├── setup.js            # Interactive setup wizard
    └── install-service.js  # Auto-install as system service
```

## License

MIT © Canamax Corp
