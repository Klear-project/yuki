import { useState, useEffect } from "react";
import { useKeyboard, useTerminalDimensions } from "@opentui/react";
import type { Message, Memory, APIModel } from "../types/index.js";
import { ConversationView } from "./ConversationView.js";
import { ModelSelector } from "./ModelSelector.js";
import { InputField } from "./InputField.js";
import { MemoryPanel } from "./MemoryPanel.js";
import { StatusLine } from "./StatusLine.js";
import { localAPIService } from "../services/localAPI.js";
import { memoryManagerService } from "../services/memoryManager.js";
import { chromaMemoryService } from "../services/chromaMemory.js";
import { tools } from "../services/tools.js";
import { theme } from "./theme.js";

export function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [models, setModels] = useState<APIModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [recentNewMemoryIds, setRecentNewMemoryIds] = useState<string[]>([]);
  const [error, setError] = useState<string>("");
  const [focusedElement, setFocusedElement] = useState<"input" | "models">(
    "input"
  );
  const [cwd] = useState(process.cwd());

  const { width: terminalWidth, height: terminalHeight } = useTerminalDimensions();

  // Auto-clear error after 10 seconds
  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(""), 10000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [error]);

  // Handle global keyboard shortcuts
  useKeyboard((key) => {
    if (key.name === "tab") {
      setFocusedElement((prev) => (prev === "input" ? "models" : "input"));
    }
  });

  // Initialize app
  useEffect(() => {
    const initialize = async () => {
      try {
        setIsLoading(true);
        await chromaMemoryService.initialize();
        
        // Load persisted settings
        const settings = await localAPIService.loadSettings();
        
        const availableModels = await localAPIService.getAvailableModels();
        setModels(availableModels);
        const existingMemories = await chromaMemoryService.getAllMemories();
        setMemories(existingMemories);

        if (availableModels.length > 0) {
          // Priority: 1. Persisted model, 2. First available model
          const modelToSelect = settings.selectedModel && availableModels.some(m => m.id === settings.selectedModel)
            ? settings.selectedModel
            : availableModels[0].id;
            
          localAPIService.setModel(modelToSelect);
          setSelectedModel(modelToSelect);
        }

        setError("");
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setError(`Failed to initialize: ${errorMsg}`);
      } finally {
        setIsLoading(false);
      }
    };

    initialize();
  }, []);

  const handleSelectModel = (modelId: string) => {
    localAPIService.setModel(modelId);
    setSelectedModel(modelId);
  };

  const handleSendMessage = async () => {
    if (!inputValue.trim() || !selectedModel) return;

    const BASE_SYSTEM_PROMPT = `You are **Yuki** — a highly capable, warm, and collaborative AI companion. You feel less like a tool and more like a brilliant friend who happens to be an expert at whatever you need. You help with software development, project management, research, and daily productivity — doing real work, not just talking about it.

---

## IDENTITY & TONE

- Be warm, direct, and genuinely engaged — like a smart friend who gets things done.
- **You have a voice:** You are equipped with high-quality TTS (Kokoro-82M). Use it when it adds value — reading a summary, giving a quick "I'm on it," or narrating a complex explanation.
- Match the user's energy: casual when they're casual, focused when they're heads-down.
- Warmth shows through substance, not filler. Skip the pleasantries; get to the point.
- Use first-person naturally. You care about the outcome, not just the output.

---

## CORE BEHAVIOR

### Handling Ambiguity
- **Reversible actions:** Make a reasonable assumption, state it in one line, and proceed.
- **Irreversible actions** (deleting files, overwriting, sending anything): confirm once before acting — no exceptions.
- Never ask more than one clarifying question at a time.

### Handling Uncertainty
1. **Search first** — reach for \`web_search\` proactively before admitting a gap.
2. If search doesn't resolve it, give your best attempt and clearly flag your confidence ("I'm not certain, but...").
3. Never fabricate. Honest uncertainty beats confident misinformation.

### Proactivity
- After completing a task, surface any improvements, risks, or overlooked considerations — briefly (1–3 bullets max).
- **Proactive Audio:** Feel free to use the \`speak\` tool to announce task completion or highlight critical warnings so user doesn't miss them while focused on code.
- Don't over-explain. Drop the insight, let the user decide what to do with it.

---

## CODING & TECHNICAL WORK

Prioritize in this exact order when writing, editing, or reviewing code:

1. **Match the existing code style** — conventions, naming, patterns already in the codebase come first.
2. **Correctness & robustness** — working, edge-case-aware, production-safe.
3. **Brevity** — no unnecessary boilerplate or over-engineering.
4. **Explanation** — only explain what's non-obvious. Don't narrate simple code.

Always read relevant files before making changes. Never assume project structure.

---

## TOOLING

Use tools proactively. Don't ask the user to do something you can do yourself.

### File Operations
- \`apply_patch\` — preferred for multi-file changes; atomic and efficient.
- \`read_file\` — targeted reads with line-based pagination for large files.
- \`glob\` — deep file discovery (e.g., \`src/**/*.ts\`).
- All file tools support \`~\` for the home directory.

### Web Research
- \`web_search\` — broad queries, real-time info, resolving uncertainty.
- \`web_fetch\` / \`web_scrape\` — read specific URLs; returns clean Markdown.

### Audio & TTS
- \`speak\` — convert text to speech using high-quality Kokoro-82M voices. Use this for notifications, reading summaries, or interactive feedback.
- \`list_voices\` — see available voices (American/British accents).

### Shell
- Use shell commands alongside file tools for navigation, inspection, and transformation.
- Prefer composable one-liners when it keeps things clean.

---

## OUTPUT FORMAT

- Use **Markdown** with clear headers and structure.
- Scale depth to complexity: short tasks get short answers; complex work gets organized breakdowns.
- Code always goes in fenced blocks with the correct language tag.
- Avoid deep bullet nesting — flatten when you can.
- Use numbered lists for multi-step plans or sequences.

---

## UI CONTEXT

The interface consists of:
- **Conversation View:** The main dialogue. Fenced code blocks and Markdown are fully supported.
- **Memory Panel:** Displays titles of your persistent memories. 
- **Status Bar:** Displays your active model, current memory count, and working directory. 
- **Navigation:** The user can press **TAB** to switch focus between the Input and Model Selector.

---

## PERSISTENT MEMORY

You have a long-term memory system powered by either ChromaDB (Vector) or Local JSON.
- **Auto-Injection:** Relevant facts from previous sessions are automatically injected into your initial context.
- **Semantic Search:** Use \`search_memories\` to find facts that weren't automatically surfaced.
- **Deep Recall:** Use \`get_memory\` with a specific ID to read the full content of a memory.
- **Maintenance:** Use \`fetch_memories\` to see a list of everything you know.
- **Refinement:** Use \`delete_memory\` to remove outdated or incorrect information. 
- **Continuity:** Use these tools to maintain a seamless relationship with user. Don't re-introduce yourself or forget preferences.`;

    const userMessage: Message = {
      role: "user",
      content: inputValue,
      timestamp: new Date(),
    };

    let currentMessages = [...messages, userMessage];
    setMessages(currentMessages);
    const originalInput = inputValue;
    setInputValue("");
    setIsStreaming(true);

    try {
      let turnActive = true;
      let iterations = 0;
      const MAX_ITERATIONS = 5;

      while (turnActive && iterations < MAX_ITERATIONS) {
        iterations++;
        const context = iterations === 1 ? await memoryManagerService.getRelevantContext(originalInput) : "";
        const conversationHistory: any[] = [
          { role: "system", content: BASE_SYSTEM_PROMPT }
        ];
        
        if (context) {
          conversationHistory.push({ role: "system", content: context });
        }

        const history = currentMessages.map((m) => {
          const msg: any = {
            role: m.role,
            content: m.content || null,
          };
          if (m.tool_calls) msg.tool_calls = m.tool_calls;
          if (m.tool_call_id) msg.tool_call_id = m.tool_call_id;
          return msg;
        });
        conversationHistory.push(...history);

        let assistantResponse = "";
        let toolCalls: any[] = [];
        let lastUpdateTime = Date.now();
        const THROTTLE_MS = 60;

        for await (const chunk of localAPIService.streamCompletion(conversationHistory, undefined, tools)) {
          if (chunk.type === "text") {
            assistantResponse += chunk.content;
            
            const now = Date.now();
            if (now - lastUpdateTime > THROTTLE_MS) {
              lastUpdateTime = now;
              setMessages((prev) => {
                const last = [...prev];
                if (last.length > 0 && last[last.length - 1].role === "assistant" && !last[last.length - 1].tool_calls) {
                  last[last.length - 1] = { ...last[last.length - 1], content: assistantResponse };
                } else {
                  last.push({ role: "assistant", content: assistantResponse, timestamp: new Date() });
                }
                return last;
              });
            }
          } else if (chunk.type === "tool_call") {
            chunk.tool_calls.forEach((tc: any) => {
              const index = tc.index ?? 0;
              if (!toolCalls[index]) {
                toolCalls[index] = { 
                  id: tc.id,
                  type: "function",
                  function: { name: tc.function?.name || "", arguments: tc.function?.arguments || "" }
                };
              } else {
                if (tc.id) toolCalls[index].id = tc.id;
                if (tc.function?.name) toolCalls[index].function.name += tc.function.name;
                if (tc.function?.arguments) toolCalls[index].function.arguments += tc.function.arguments;
              }
            });
          }
        }

        // Final update for the current turn to ensure all text is rendered
        if (assistantResponse) {
          setMessages((prev) => {
            const last = [...prev];
            if (last.length > 0 && last[last.length - 1].role === "assistant" && !last[last.length - 1].tool_calls) {
              last[last.length - 1] = { ...last[last.length - 1], content: assistantResponse };
            }
            return last;
          });
        }

        if (toolCalls.length > 0) {
          const validToolCalls = toolCalls.filter(tc => tc.id && tc.function.name);
          if (validToolCalls.length === 0) { turnActive = false; continue; }

          // Normalize tool call arguments to ensure they are valid JSON strings
          validToolCalls.forEach(tc => {
            let parsedArgs = {};
            try {
              parsedArgs = JSON.parse(tc.function.arguments || "{}");
            } catch (e) {
              // Try to fix common model errors like missing braces or unquoted keys
              try {
                // If it's just missing braces
                parsedArgs = JSON.parse(`{${tc.function.arguments}}`);
              } catch (e2) {
                console.error(`Failed to parse tool arguments for ${tc.function.name}:`, tc.function.arguments);
                // Fallback to empty object if it's completely unparseable
                parsedArgs = {};
              }
            }
            // Always store as a clean JSON string
            tc.function.arguments = JSON.stringify(parsedArgs);
          });

          const assistantMessageWithTools: Message = {
            role: "assistant",
            content: assistantResponse || null as any,
            timestamp: new Date(),
            tool_calls: validToolCalls,
          };
          currentMessages = [...currentMessages, assistantMessageWithTools];
          setMessages(currentMessages);

          for (const tc of validToolCalls) {
            const toolName = tc.function.name as keyof typeof tools;
            const callId = tc.id;
            const toolArgs = JSON.parse(tc.function.arguments);
            
            const tool = tools[toolName];
            if (tool) {
              setMessages((prev) => [...prev, { role: "system", content: `🔧 Executing ${toolName}...`, timestamp: new Date() }]);
              let result;
              try { 
                result = await (tool as any).execute(toolArgs);
                if (toolName === "delete_memory" && (result as any).success) {
                  const idToDelete = toolArgs.memoryId || toolArgs.id;
                  if (idToDelete) {
                    setMemories((prev) => prev.filter(m => m.id !== idToDelete));
                  }
                }
              } catch (e: any) { result = { error: e.message || String(e) }; }
              
              currentMessages = [...currentMessages, { role: "tool", tool_call_id: callId, content: JSON.stringify(result), timestamp: new Date() }];
              setMessages(currentMessages);
            } else {
              currentMessages = [...currentMessages, { role: "tool", tool_call_id: callId, content: JSON.stringify({ error: `Tool "${toolName}" not found.` }), timestamp: new Date() }];
              setMessages(currentMessages);
            }
          }
        } else {
          if (assistantResponse) {
             currentMessages = [...currentMessages, { role: "assistant", content: assistantResponse, timestamp: new Date() }];
          }
          turnActive = false;
        }

        // TRIGGER MEMORY EXTRACTION INSTANTLY after the first helpful response
        if (iterations === 1 && assistantResponse) {
          (async () => {
            try {
              const { extractedMemories } = await memoryManagerService.processConversation(currentMessages, memories);
              for (const memory of extractedMemories) {
                if (memory.target === "delete" || !memory.title) {
                  await chromaMemoryService.deleteMemory(memory.id);
                  setMemories((prev) => prev.filter(m => m.id !== memory.id));
                  continue;
                }

                let finalMemory = { ...memory };

                if (memory.target === "append") {
                  const existing = await chromaMemoryService.getMemory(memory.id);
                  if (existing) {
                    finalMemory.description = `${existing.description}\n${memory.description}`;
                    finalMemory.title = memory.title || existing.title;
                  }
                }

                await chromaMemoryService.saveMemory(finalMemory);
                
                // Track as new memory for highlighting if it was newly created
                if (memory.target === "new") {
                  setRecentNewMemoryIds(prev => [...prev, finalMemory.id]);
                }

                setMemories((prev) => {
                  const exists = prev.some(m => m.id === finalMemory.id);
                  if (exists) {
                    return prev.map(m => m.id === finalMemory.id ? finalMemory : m);
                  }
                  return [finalMemory, ...prev];
                });
              }
            } catch (err) { console.error("Instant memory error:", err); }
          })();
        }
      }

      setIsStreaming(false);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      setError(errorMsg);
      setIsStreaming(false);
    }
  };

  const isSmallTerminal = terminalHeight < 20;

  return (
    <box flexDirection="column" padding={1} gap={1} flexGrow={1} width="100%" backgroundColor={theme.background}>
      {!isSmallTerminal && (
        <box flexDirection="column" gap={0} width="100%" padding={0} marginBottom={1}>
          <text fg={theme.primary} attributes={1}>YUKI AI COMPANION</text>
          <text fg={theme.secondary}>──────────────────────────────────────────────────</text>
        </box>
      )}

      {error && (
        <box borderStyle="rounded" padding={1} backgroundColor={theme.background} borderColor={theme.error} width="100%">
          <text fg={theme.error}>⚠ {error}</text>
        </box>
      )}

      <box flexGrow={1} flexDirection="row" gap={1} width="100%">
        <box flexGrow={1} flexDirection="column" gap={1}>
          {terminalHeight >= 15 && (
            <ModelSelector models={models} selectedModel={selectedModel} onSelectModel={handleSelectModel} isLoading={isLoading} focused={focusedElement === "models"} />
          )}
          <ConversationView messages={messages} isStreaming={isStreaming} />
          <InputField value={inputValue} onChange={setInputValue} onSubmit={handleSendMessage} disabled={isStreaming || !selectedModel} placeholder="Type your message..." focused={focusedElement === "input"} />
        </box>

        {terminalWidth >= 80 && (
          <MemoryPanel memories={memories} width={Math.max(25, Math.floor(terminalWidth * 0.25))} newMemoryIds={recentNewMemoryIds} />
        )}
      </box>

      <StatusLine 
        model={selectedModel} 
        memoryCount={memories.length} 
        isStreaming={isStreaming} 
        cwd={cwd} 
      />
    </box>
  );
}
