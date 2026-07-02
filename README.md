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

> ⚠️ **QUAN TRỌNG:** Model dropdown trong VS Code Claude Code được điều khiển bởi **2 nơi khác nhau**. Bỏ sót 1 nơi sẽ khiến model không hiện hoặc không hoạt động.

### Nơi 1: VS Code User Settings (quyết định Dropdown hiển thị gì)

File: `%APPDATA%\Code\User\settings.json` (Windows) hoặc `~/Library/Application Support/Code/User/settings.json` (macOS)

```jsonc
{
  "claudeCode.environmentVariables": {
    // === Bắt buộc ===
    "ANTHROPIC_BASE_URL": "http://localhost:8787",
    "ANTHROPIC_AUTH_TOKEN": "sk-your-api-key",
    "CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY": "1",

    // === Model mặc định (hiện trong dropdown) ===
    "ANTHROPIC_MODEL": "occ/claude-sonnet-4-6",

    // === Haiku slot ===
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "occ/claude-haiku-4-5-20251001",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL_NAME": "occ/claude-haiku-4-5-20251001",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL_DESCRIPTION": "Only Claude Code",

    // === Sonnet slot ===
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "occ/claude-sonnet-4-6",
    "ANTHROPIC_DEFAULT_SONNET_MODEL_NAME": "occ/claude-sonnet-4-6",
    "ANTHROPIC_DEFAULT_SONNET_MODEL_DESCRIPTION": "Only Claude Code",

    // === Opus slot ===
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "ccf/claude-opus-4-8",
    // Không cần _NAME và _DESCRIPTION cho Opus (tự hiện)

    // === Custom model slot (thêm 1 model tùy ý) ===
    "ANTHROPIC_CUSTOM_MODEL_OPTION": "cd/gpt-5.4",
    "ANTHROPIC_CUSTOM_MODEL_OPTION_NAME": "cd/gpt-5.4",
    "ANTHROPIC_CUSTOM_MODEL_OPTION_DESCRIPTION": "Codex GPT-5.4"
  }
}
```

### Nơi 2: Proxy Model List (quyết định API chấp nhận model nào)

File: `gateway.js` (hoặc `config.json` nếu dùng bản config-driven) → `FULL_MODEL_LIST`

```js
const FULL_MODEL_LIST = [
  "occ/claude-sonnet-4-6",
  "occ/claude-haiku-4-5-20251001",
  "ccf/claude-opus-4-8",        // Provider ccf
  "occ/claude-opus-4-7",
  "cd/gpt-5.4",
];
```

### Nơi 3 (tùy chọn): Claude Code CLI settings

File: `~/.claude/settings.json`

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "http://localhost:8787",
    "ANTHROPIC_AUTH_TOKEN": "sk-your-key"
  },
  "modelOverrides": {
    "claude-sonnet-4-6": "occ/claude-sonnet-4-6",
    "claude-opus-4-8": "ccf/claude-opus-4-8"
  }
}
```

---

## 🔄 Cập nhật Model — Quy trình từng bước

> Ví dụ: Đổi Opus từ provider `occ` sang `ccf`

### Bước 1: Sửa VS Code User Settings (dropdown)

Mở `%APPDATA%\Code\User\settings.json`, đổi:
```diff
- "ANTHROPIC_DEFAULT_OPUS_MODEL": "occ/claude-opus-4-8",
+ "ANTHROPIC_DEFAULT_OPUS_MODEL": "ccf/claude-opus-4-8",
```

### Bước 2: Sửa Proxy Model List

Mở `gateway.js` (hoặc `vilao-gateway.js`), cập nhật `FULL_MODEL_LIST`:
```diff
  const FULL_MODEL_LIST = [
    "occ/claude-sonnet-4-6",
-   "occ/claude-opus-4-8",
+   "ccf/claude-opus-4-8",
  ];
```

**Nếu prefix mới chưa có trong `STANDARD_PREFIXES`**, thêm vào để tránh bị encode:
```diff
- if (prefix !== 'occ' && prefix !== 'cd') {
+ if (prefix !== 'occ' && prefix !== 'cd' && prefix !== 'ccf') {
```

### Bước 3: Sửa Claude CLI Settings (nếu dùng Claude Code CLI)

Mở `~/.claude/settings.json`, đổi `modelOverrides`:
```diff
- "claude-opus-4-8": "occ/claude-opus-4-8"
+ "claude-opus-4-8": "ccf/claude-opus-4-8"
```

### Bước 4: Restart

1. Restart proxy: tắt rồi chạy lại `node gateway.js`
2. Reload VS Code: `Ctrl+Shift+P` → `Developer: Reload Window`

---

## ⚠️ Lưu ý quan trọng

### Model Encoding (prefix trùng tên)

Khi **2 provider cùng có model tên giống nhau** (ví dụ cả `occ` và `ccf` đều có `claude-opus-4-8`), proxy sẽ encode prefix vào tên model để phân biệt:

| Prefix | Loại | Hiển thị trong Claude |
|--------|-------|----------------------|
| `occ` | Standard (không encode) | `occ/claude-opus-4-8` |
| `ccf` | Standard (không encode) | `ccf/claude-opus-4-8` |
| `krr` | Encoded | `krr/claude-[krr]-sonnet-4-6` |
| `hoho/cv` | Encoded | `hoho/cv/claude-[cv]-opus-4.8` |

**Prefix chuẩn** (`occ`, `cd`, `ccf`) giữ nguyên tên → Claude Code nhận ra.
**Prefix lạ** bị encode `[prefix]` → Claude Code **không hiện** trong dropdown (chỉ gọi được qua API).

### Thêm prefix chuẩn mới

Sửa dòng này trong `gateway.js`:
```js
if (prefix !== 'occ' && prefix !== 'cd' && prefix !== 'ccf') {
//                                         ^^^^^^^^^^^^^^^^^ thêm prefix mới ở đây
```

---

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

