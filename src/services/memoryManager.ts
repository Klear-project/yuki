import { localAPIService } from "./localAPI.js";
import { config } from "../config/index.js";
import { Message, Memory } from "../types/index.js";
import fs from "fs/promises";
import path from "path";

class MemoryManagerService {
  private contextFilePath: string;

  constructor() {
    this.contextFilePath = config.contextFilePath;
  }

  async processConversation(
    messages: Message[],
    _existingMemories: Memory[] = []
  ): Promise<{
    extractedMemories: Memory[];
    updatedContext: string;
  }> {
    console.log(`[MemoryManager] Starting extraction from ${messages.length} messages...`);
    
    try {
      const { chromaMemoryService } = await import("./chromaMemory.js");
      const currentMemories = await chromaMemoryService.getAllMemories();
      
      // Filter out complex tool calls/results for cleaner extraction context
      const cleanMessages = messages
        .filter(m => m.role === "user" || (m.role === "assistant" && m.content))
        .slice(-20);
      
      const contextContent = await this.readContextFile();

      const prompt = this.buildMemoryExtractionPrompt(
        cleanMessages,
        contextContent,
        currentMemories
      );

      let responseText = "";
      // Use configured model for high-quality extraction
      const stream = localAPIService.streamCompletion([
        {
          role: "system",
          content: "You are a mandatory memory extraction engine. Your ONLY purpose is to find facts and store them. Do not engage in conversation. Respond ONLY with structured JSON.",
        },
        {
          role: "system",
          content: `CURRENT STATE:\nContext Summary: ${contextContent || "Empty"}\nExisting Memories: ${currentMemories.length} entries.`,
        },
        {
          role: "user",
          content: prompt,
        },
      ], config.openaiModel);

      for await (const chunk of (stream as any)) {
        if (chunk.type === "text") {
          responseText += chunk.content;
        }
      }

      const extractedMemories = this.parseMemoriesFromResponse(responseText);
      console.log(`[MemoryManager] Extracted ${extractedMemories.length} memory actions.`);

      // Update context file with summary
      const updatedContext = await this.updateContextFile(
        responseText,
        contextContent
      );
      
      if (updatedContext) {
        console.log(`[MemoryManager] Context updated: "${updatedContext}"`);
      }

      return {
        extractedMemories,
        updatedContext,
      };
    } catch (error) {
      console.error("[MemoryManager] Extraction error:", error);
      return { extractedMemories: [], updatedContext: "" };
    }
  }

  async getRelevantContext(query: string): Promise<string> {
    try {
      const contextContent = await this.readContextFile();
      const lastContext = contextContent.split("\n").filter(Boolean).pop() || "";

      const { chromaMemoryService } = await import("./chromaMemory.js");
      const relevantMemories = await chromaMemoryService.searchMemories(query, 3);

      if (relevantMemories.length === 0 && !lastContext) return "";

      let contextMessage = "### PERSISTENT MEMORY RECALL\n";
      if (lastContext) contextMessage += `RECENT SUMMARY: ${lastContext}\n`;

      if (relevantMemories.length > 0) {
        contextMessage += "RELEVANT FACTS:\n";
        relevantMemories.forEach((m: Memory) => {
          contextMessage += `- ${m.title}: ${m.description}\n`;
        });
      }

      return contextMessage + "\n";
    } catch (error) {
      return "";
    }
  }

  private buildMemoryExtractionPrompt(
    messages: Message[],
    contextContent: string,
    existingMemories: Memory[]
  ): string {
    const conversationText = messages
      .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
      .join("\n");

    const memoriesList = existingMemories
      .map((m) => `ID: ${m.id} | Title: ${m.title} | Content: ${m.description}`)
      .join("\n");

    return `### TASK: MULTI-DIMENSIONAL MEMORY EXTRACTION & MANAGEMENT
Analyze the dialogue and manage the user's persistent memory. Capture technical facts, project context, and personal preferences.

CONVERSATION:
${conversationText}

CURRENT STATE:
Context: ${contextContent || "Empty"}
Existing Memories:
${memoriesList || "None"}

### EXTRACTION RULES:
1. **TARGETING:** For each finding, decide the "target" action:
   - "new": Creating a brand new fact.
   - "append": Adding info to an existing memory (must provide the ID).
   - "replace": Overwriting an existing memory with better/corrected info (must provide the ID).
   - "delete": Remove an existing memory if it is no longer true or relevant (must provide the ID).
2. **CATEGORIES:** Organize facts into logical categories (e.g., "Project Info", "User Preference", "Technical Fact", "Environment").
3. **DELETION TRIGGERS:** If you set "target" to "delete" OR set the "title" to an empty string (""), the memory will be permanently removed.
4. **NO NEGATIVE MEMORIES:** Do NOT create memories stating that information is missing.
5. **ONLY NEW/UPDATED INFO:** Do not repeat what is already known unless appending/replacing.
6. **JSON ONLY:** Output must be valid JSON.

### FORMAT:
{
  "newMemories": [
    { 
      "id": "existing_id_if_append_or_replace",
      "title": "Topic Title", 
      "description": "High-fidelity fact",
      "category": "Logical Category",
      "target": "new | append | replace"
    }
  ],
  "updatedContext": "Comprehensive one-sentence status update"
}`;
  }

  private parseMemoriesFromResponse(response: string): Memory[] {
    try {
      const start = response.indexOf("{");
      const end = response.lastIndexOf("}");
      if (start === -1 || end === -1) return [];

      const jsonStr = response.substring(start, end + 1);
      const parsed = JSON.parse(jsonStr);
      
      return (parsed.newMemories || []).map(
        (m: { id?: string; title: string; description: string; category?: string; target?: string }) => {
          const isUpdate = m.target === "append" || m.target === "replace" || m.target === "delete";
          return {
            id: isUpdate && m.id ? m.id : `mem_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            title: m.title,
            description: m.description,
            category: m.category,
            timestamp: new Date(),
            target: (m.target as any) || "new"
          };
        }
      );
    } catch {
      return [];
    }
  }

  private async readContextFile(): Promise<string> {
    try {
      return await fs.readFile(this.contextFilePath, "utf-8");
    } catch {
      return "";
    }
  }

  private async updateContextFile(
    newContent: string,
    _existingContent: string
  ): Promise<string> {
    try {
      const start = newContent.indexOf("{");
      const end = newContent.lastIndexOf("}");
      if (start === -1) return "";

      const parsed = JSON.parse(newContent.substring(start, end + 1));
      const updatedContext = parsed.updatedContext || "";
      if (!updatedContext) return "";

      const timestamp = new Date().toISOString();
      const contextEntry = `\n[${timestamp}] ${updatedContext}`;
      await fs.mkdir(path.dirname(this.contextFilePath), { recursive: true });
      await fs.appendFile(this.contextFilePath, contextEntry, "utf-8");

      return updatedContext;
    } catch {
      return "";
    }
  }
}

export const memoryManagerService = new MemoryManagerService();
