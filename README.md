> [!WARNING]
> The safe guards for commands are not implemented yet. Use with caution and do not run as root. Always review the code before running, especially if you are not familiar with it. Use at your own risk.
> This project is heavily in development and may be (is) unstable. Expect breaking changes and missing features. Contributions are welcome, but please check open issues and the project board before starting work.

# Yuki - Your Local AI Companion

Yuki is a persistent, intelligent AI companion that learns and remembers. Built with TypeScript, OpenTUI, and ChromaDB, Yuki combines a powerful local AI model with semantic memory retrieval.

## Features

✨ **Dual-Model Architecture**
- **Main Brain**: Your local OpenAI-compatible API for primary interactions
- **Memory Manager**: GPT-5-mini(or same model from same api) for intelligent memory extraction and archival

📚 **Persistent Memory**
- **Semantic search**: Vector similarity search via ChromaDB (optional).
- **Accumulated context**: A summary file that grows over time to provide high-level continuity.
- **Memories survive across sessions**. currently doesnt have session management though...

💻 **Rich Terminal UI**
- OpenTUI-based interface with React components
- Text-first interaction model
- Future-ready audio hooks for voice support

## Quick Start

### Prerequisites
- [Bun](https://bun.sh) runtime (Node.js compatible)
- Local OpenAI-compatible API running (e.g., Ollama, vLLM)
- OpenAI API key (for memory manager)
- Chromadb installed via python or npm or bun

### Installation

1. Clone or navigate to the project directory
```bash
cd /home/land/Documents/projects/yuki
```

2. Create `.env` file from template
```bash
cp .env.example .env
```

3. Edit `.env` and add your OpenAI API key
```bash
OPENAI_API_KEY=sk-your-key-here
```

4. Install dependencies
```bash
bun install
```

### Running Yuki

**Development mode** (live reload):
```bash
bun run dev

# (For chroma mode)
./scripts/start_chroma.sh 

# (to start tts server.)
./scripts/tts_server.py

```

**Global Installation (Add to PATH)**:
1. Build the project: `bun run build`
2. Link globally: `bun link` (or `sudo npm link`)
3. Run from anywhere: `yuki`

**Build Standalone Binary**:
```bash
bun run build:bin
./dist/yuki
```

## Architecture

### Directory Structure
```
yuki/
├── src/                             # TypeScript source code
│   ├── index.tsx                    # Main entry point & app initialization
│   ├── config/
│   │   └── index.ts                 # Configuration loader & defaults
│   ├── types/
│   │   └── index.ts                 # TypeScript interfaces & types
│   ├── services/
│   │   ├── localAPI.ts              # Local OpenAI-compatible API client
│   │   ├── memoryManager.ts         # GPT-4 mini memory extraction & archival
│   │   ├── chromaMemory.ts          # ChromaDB vector storage operations
│   │   ├── tts.ts                   # Text-to-speech service
│   │   └── tools.ts                 # Tool definitions & handlers
│   └── ui/                          # OpenTUI React components
│       ├── App.tsx                  # Main orchestration & state management
│       ├── ConversationView.tsx     # Message display & conversation history
│       ├── InputField.tsx           # User text input component
│       ├── ModelSelector.tsx        # Model selection UI
│       ├── MemoryPanel.tsx          # Memory search & display
│       ├── StatusLine.tsx           # Status indicators
│       └── theme.ts                 # UI theming & styling
├── data/                            # Runtime data storage
│   ├── settings.json                # User settings & preferences
│   ├── memories/                    # Memory storage (ChromaDB & backups)
│   │   ├── chroma.sqlite3           # ChromaDB vector database
│   │   ├── backups/                 # JSON memory backups
│   │   └── [collection-ids]/        # ChromaDB collection directories
│   ├── context/                     # Accumulated context
│   │   └── context.txt              # Rolling context summary file
│   └── models/                      # Local model files
│       └── kokoro-v1.0-quant.onnx   # TTS model (quantized)
├── scripts/                         # Utility scripts
│   ├── start_chroma.sh              # ChromaDB server startup
│   ├── start_chroma.bat             # Windows ChromaDB startup
│   └── tts_server.py                # Text-to-speech server
├── tests/                           # Test suite
│   └── architecture.test.ts         # Architecture validation tests
├── k/                               # Python virtual environment
│   └── lib/python3.14/site-packages/ # Python dependencies
├── delete_collections.ts            # Utility to clean memory collections
├── package.json                     # Node dependencies & scripts
├── tsconfig.json                    # TypeScript configuration
├── .env.example                     # Environment variables template
└── README.md                        # This file
```

### Key Services

#### LocalAPIService (`src/services/localAPI.ts`)
Communicates with your local OpenAI-compatible API.
- `getAvailableModels()` - Fetch available models from local API
- `setModel(modelId)` - Select model for Main Brain
- `streamCompletion(messages, tools?)` - Stream responses with optional tool calls

#### MemoryManagerService (`src/services/memoryManager.ts`)
GPT-5-mini background worker for intelligent memory extraction.
- `processConversation(messages, memories)` - Extract important facts from conversation
- `archiveMemories()` - Move memories to persistent storage
- Manages rolling context window for token efficiency
- Updates persistent `context.txt` accumulation file
- Supports both ChromaDB and local JSON storage

#### ChromaMemoryService (`src/services/chromaMemory.ts`)
storage manager supporting dual backends.
- **ChromaMode**: Vector embeddings for semantic similarity search
  - Stores in ChromaDB with persistent SQLite backend
  - Enables intelligent memory retrieval based on content similarity and some other vector database semantic search shi if it does decide to work.
- **LocalMode**: File-based JSON storage with keyword fallback
  - Stores individual JSON files in `./data/memories/backups/`

#### TextToSpeechService (`src/services/tts.ts`)
Audio synthesis for voice output.
- Supports local TTS via ONNX Runtime (Kokoro model)
- Optional external TTS server integration
- Async processing to avoid blocking UI

#### ToolsService (`src/services/tools.ts`)
Tool/function calling framework.


## Configuration

### Settings File (`data/settings.json`)
Controls storage backend and model selection at runtime:
```json
{
  "selectedModel": "claude-haiku-4.5",
  "memoryStorageType": "chroma"
}
```
- **selectedModel**: Model used for Main Brain (must support tool calls for full functionality)
- **memoryStorageType**: `"chroma"` (vector DB) or `"local"` (JSON files)

### Memory Storage Backends
Choose between two backends in `data/settings.json`:
- **`"chroma"`**: Uses ChromaDB for vector-based semantic search
  - Requires ChromaDB server running (via `scripts/start_chroma.sh`)
  - Enables intelligent memory retrieval based on content similarity
  - Better for large memory collections
- **`"local"`**: Uses JSON files with keyword-based search
  - No external dependencies
  - Memories stored in `./data/memories/backups/`
  - Simpler setup, suitable for smaller deployments

### Environment Variables
Create a `.env` file with the following:
```bash
# Local OpenAI API endpoint (required)
LOCAL_API_URL=http://localhost:4141/v1

# OpenAI API key (required for memory manager)
OPENAI_API_KEY=sk-...

# OpenAI model for memory extraction (default: gpt-4-mini)
OPENAI_MODEL=gpt-4-mini

# ChromaDB storage path (if using chroma storage)
CHROMA_DB_PATH=./data/memories

# Debug and logging
DEBUG=false
LOG_LEVEL=info
```

## How It Works


1. **User sends message**
2. **App searches memories** 
   - If ChromaDB mode: semantic search via vector similarity
   - If Local mode: keyword-based search in JSON files
3. **Main Brain receives** message + relevant memories + accumulated context
4. **App streams response** from local API(AI can call tool for audio output if needed)
5. **Memory Manager extracts** important facts asynchronously
6. **Memories are saved** to the configured backend (ChromaDB or Local JSON) by the memory manager
7. **Context file** is updated with new conversation summary (again by memory manager)

## Troubleshooting

### "Unable to connect to local API"
- Verify local API is running at `LOCAL_API_URL`
- Check that `/v1/models` endpoint responds
- Verify firewall/network allows connection
- Check `.env` file has correct `LOCAL_API_URL`

### "OPENAI_API_KEY is required"
- Create `.env` file from `.env.example`
- Add valid OpenAI API key
- Restart Yuki

## Development

### Adding New Tools
Define tools in `src/services/tools.ts`:
- Add tool definitions to the tools array
- Implement execution handlers for each tool
- Update types in `src/types/index.ts` if needed

## Future Enhancements

- [ ] Voice input via audio recording
- [x] Voice output with text-to-speech 
- [ ] Custom memory support 

## License

[![GNU GPLv3 Image](https://www.gnu.org/graphics/gplv3-127x51.png)](http://www.gnu.org/licenses/gpl-3.0.en.html)

## Support

For issues or questions, check:
1. `.env` configuration (most issues)
2. Local API connectivity
3. OpenAI API key validity
4. Chroma server status (if using ChromaDB)
5. Directory permissions on `./data/`
6. post in issues.