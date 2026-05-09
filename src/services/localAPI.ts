import axios from "axios";
import { zodSchema } from "ai";
import fs from "fs/promises";
import path from "path";
import { config } from "../config/index.js";
import { APIModel, AppSettings } from "../types/index.js";

class LocalAPIService {
  private baseUrl: string;
  private selectedModel: string = "";
  private memoryStorageType: "local" | "chroma" = config.memoryStorageType;
  private headers: Record<string, string> = {};

  constructor() {
    this.baseUrl = config.localApiUrl;
    if (config.localApiKey) {
      this.headers = {
        Authorization: `Bearer ${config.localApiKey}`,
      };
    }
  }

  /**
   * Load settings from disk
   */
  async loadSettings(): Promise<AppSettings> {
    try {
      const data = await fs.readFile(config.settingsFilePath, "utf-8");
      const settings = JSON.parse(data) as AppSettings;
      if (settings.selectedModel) {
        this.selectedModel = settings.selectedModel;
      }
      if (settings.memoryStorageType) {
        this.memoryStorageType = settings.memoryStorageType;
      }
      return settings;
    } catch (error) {
      return {
        selectedModel: this.selectedModel,
        memoryStorageType: this.memoryStorageType
      };
    }
  }

  /**
   * Save settings to disk
   */
  async saveSettings(): Promise<void> {
    try {
      const settings: AppSettings = { 
        selectedModel: this.selectedModel,
        memoryStorageType: this.memoryStorageType 
      };
      await fs.mkdir(path.dirname(config.settingsFilePath), { recursive: true });
      await fs.writeFile(config.settingsFilePath, JSON.stringify(settings, null, 2), "utf-8");
    } catch (error) {
      console.error("Failed to save settings:", error);
    }
  }

  /**
   * Fetch available models from the local API
   */
  async getAvailableModels(): Promise<APIModel[]> {
    try {
      const response = await axios.get<{ data: APIModel[] }>(
        `${this.baseUrl}/models`,
        { headers: this.headers }
      );
      return response.data.data;
    } catch (error) {
      console.error("Failed to fetch models from local API:", error);
      throw new Error("Unable to connect to local API at " + this.baseUrl);
    }
  }

  /**
   * Set the model to use for Main Brain
   */
  setModel(modelId: string): void {
    this.selectedModel = modelId;
    this.saveSettings(); // Persist change
  }

  /**
   * Get currently selected model
   */
  getSelectedModel(): string {
    return this.selectedModel;
  }

  /**
   * Get currently selected memory storage type
   */
  getMemoryStorageType(): "local" | "chroma" {
    return this.memoryStorageType;
  }

  /**
   * Stream a response from the main brain model
   */
  async *streamCompletion(
    messages: { role: string; content: string }[],
    modelOverride?: string,
    tools?: any
  ) {
    const modelToUse = modelOverride || this.selectedModel;

    if (!modelToUse) {
      throw new Error("No model selected. Please select a model first.");
    }

    try {
      const payload: any = {
        model: modelToUse,
        messages,
        stream: true,
        temperature: 0.7,
        max_tokens: 2048,
      };

      if (tools) {
        // Convert AI SDK tools to OpenAI tool format
        payload.tools = Object.entries(tools).map(([name, tool]: [string, any]) => {
          const schema = tool.inputSchema ? zodSchema(tool.inputSchema).jsonSchema : undefined;
          
          return {
            type: "function",
            function: {
              name,
              description: tool.description,
              parameters: schema,
            },
          };
        });
      }

      const response = await axios.post(
        `${this.baseUrl}/chat/completions`,
        payload,
        {
          responseType: "stream",
          headers: this.headers,
        }
      );

      const stream = response.data;
      let buffer = "";

      for await (const chunk of stream) {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() || ""; // Keep the last partial line in buffer

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine) continue;

          if (trimmedLine.startsWith("data: ")) {
            const data = trimmedLine.slice(6);
            if (data === "[DONE]") {
              return;
            }
            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices[0]?.delta;
              
              // Handle text content
              if (delta?.content) {
                yield { type: "text", content: delta.content };
              }

              // Handle tool calls (function calling)
              if (delta?.tool_calls) {
                yield { type: "tool_call", tool_calls: delta.tool_calls };
              }
            } catch (e) {
              // Skip parsing errors for incomplete lines
            }
          }
        }
      }
    } catch (error: any) {
      if (error.response?.data) {
        // Since it's responseType: 'stream', we might need to consume the stream to see the error message
        try {
          // If the error response is small enough, it might be readable
          const data = error.response.data;
          if (typeof data.on === 'function') {
             // It's a stream, try to read a bit
             console.error("API Error (Stream):", error.message);
          } else {
             console.error("API Error Body:", JSON.stringify(data));
          }
        } catch (e) {}
      }
      console.error("Streaming error:", error.message || error);
      throw error;
    }
  }
}

export const localAPIService = new LocalAPIService();
