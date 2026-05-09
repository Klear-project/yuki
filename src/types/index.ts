export interface Memory {
  id: string;
  title: string;
  description: string;
  timestamp: Date;
  category?: string;
  metadata?: Record<string, unknown>;
  target?: "append" | "replace" | "new" | "delete";
}

// Message structure for conversation
export interface Message {
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  timestamp?: Date;
  tool_calls?: any[];
  tool_call_id?: string;
}

// Conversation context
export interface ConversationContext {
  messages: Message[];
  memories: Memory[];
  memoryContext: string; // The summarized context file
}

// API Model response
export interface APIModel {
  id: string;
  object: string;
  owned_by: string;
  permission: unknown[];
  created: number;
}

// Memory Manager task
export interface MemoryManagerTask {
  conversationSlice: Message[];
  existingContext: string;
  memories: Memory[];
}

export interface AppSettings {
  selectedModel?: string;
  memoryStorageType?: "local" | "chroma";
}
