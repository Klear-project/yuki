import { Memory } from "../types/index.js";
import { config } from "../config/index.js";
import fs from "fs/promises";
import path from "path";
import { ChromaClient, Collection } from "chromadb";
import { localAPIService } from "./localAPI.js";

export interface IMemoryService {
  initialize(): Promise<void>;
  saveMemory(memory: Memory): Promise<void>;
  searchMemories(query: string, limit?: number): Promise<Memory[]>;
  getAllMemories(): Promise<Memory[]>;
  getMemory(memoryId: string): Promise<Memory | null>;
  deleteMemory(memoryId: string): Promise<void>;
}

class LocalMemoryService implements IMemoryService {
  private memoryDir: string;
  private backupDir: string;
  private initialized = false;

  constructor() {
    this.memoryDir = config.chromaDbPath;
    this.backupDir = path.join(this.memoryDir, "backups");
  }

  async initialize(): Promise<void> {
    try {
      await fs.mkdir(this.backupDir, { recursive: true });
      this.initialized = true;
      console.log("[LocalMemory] initialized");
    } catch (error) {
      console.error("[LocalMemory] Failed to initialize:", error);
    }
  }

  async saveMemory(memory: Memory): Promise<void> {
    if (!this.initialized) await this.initialize();
    try {
      const filename = path.join(this.backupDir, `${memory.id}.json`);
      await fs.writeFile(filename, JSON.stringify(memory, null, 2));
    } catch (error) {
      console.error("[LocalMemory] Failed to save memory:", error);
    }
  }

  async searchMemories(query: string, limit: number = 5): Promise<Memory[]> {
    const all = await this.getAllMemories();
    const q = query.toLowerCase();
    const keywords = q.split(/\s+/).filter(k => k.length > 2);
    if (keywords.length === 0) return all.slice(0, limit);

    return all
      .map(m => {
        const title = m.title.toLowerCase();
        const desc = m.description.toLowerCase();
        let score = 0;
        keywords.forEach(k => {
          if (title.includes(k)) score += 2;
          if (desc.includes(k)) score += 1;
        });
        return { memory: m, score };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(item => item.memory)
      .slice(0, limit);
  }

  async getAllMemories(): Promise<Memory[]> {
    if (!this.initialized) await this.initialize();
    try {
      const files = await fs.readdir(this.backupDir);
      const jsonFiles = files.filter(f => f.endsWith(".json"));
      const memories: Memory[] = [];
      for (const file of jsonFiles) {
        const content = await fs.readFile(path.join(this.backupDir, file), "utf-8");
        const memory = JSON.parse(content);
        memory.timestamp = new Date(memory.timestamp);
        memories.push(memory);
      }
      return memories.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    } catch (error) {
      console.error("[LocalMemory] Failed to load memories:", error);
      return [];
    }
  }

  async getMemory(memoryId: string): Promise<Memory | null> {
    try {
      const filename = path.join(this.backupDir, `${memoryId}.json`);
      const content = await fs.readFile(filename, "utf-8");
      const memory = JSON.parse(content);
      memory.timestamp = new Date(memory.timestamp);
      return memory;
    } catch {
      return null;
    }
  }

  async deleteMemory(memoryId: string): Promise<void> {
    try {
      const filename = path.join(this.backupDir, `${memoryId}.json`);
      await fs.unlink(filename);
    } catch (error: any) {
      console.error("[LocalMemory] Failed to delete memory:", error);
      throw error;
    }
  }
}

class ChromaDBService implements IMemoryService {
  private client: ChromaClient;
  private collection: Collection | null = null;
  private collectionName = "yuki_memories";
  private initialized = false;

  constructor() {
    this.client = new ChromaClient({ path: config.chromaApiUrl });
  }

  async initialize(): Promise<void> {
    try {
      this.collection = await this.client.getOrCreateCollection({
        name: this.collectionName,
      });
      this.initialized = true;
      console.log("[ChromaDB] initialized");
      
      this.preloadEmbeddingModel();
    } catch (error) {
      console.error("[ChromaDB] Failed to initialize. Ensure ChromaDB server is running at", config.chromaApiUrl);
      throw error;
    }
  }

  private preloadEmbeddingModel(): void {
    if (!this.collection) return;
    
    (async () => {
      try {
        console.log("[ChromaDB] Preloading embedding model...");
        await this.collection!.query({
          queryTexts: ["warmup"],
          nResults: 1,
        });
        console.log("[ChromaDB] Embedding model preloaded successfully");
      } catch (error) {
        console.error("[ChromaDB] Embedding preload failed (non-critical):", error);
      }
    })();
  }

  async saveMemory(memory: Memory): Promise<void> {
    if (!this.initialized) await this.initialize();
    if (!this.collection) throw new Error("ChromaDB collection not initialized");

    const metadata: Record<string, any> = {
      title: memory.title,
      timestamp: memory.timestamp.toISOString(),
    };

    if (memory.category) metadata.category = memory.category;
    if (memory.metadata) {
      Object.entries(memory.metadata).forEach(([key, value]) => {
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
          metadata[`meta_${key}`] = value;
        }
      });
    }

    await this.collection.upsert({
      ids: [memory.id],
      metadatas: [metadata],
      documents: [memory.description],
    });
  }

  async searchMemories(query: string, limit: number = 5): Promise<Memory[]> {
    if (!this.initialized) await this.initialize();
    if (!this.collection) return [];

    const results = await this.collection.query({
      queryTexts: [query],
      nResults: limit,
    });

    const memories: Memory[] = [];
    if (results.ids[0]) {
      for (let i = 0; i < results.ids[0].length; i++) {
        const metadata = results.metadatas[0][i] as any;
        const memoryMetadata: Record<string, any> = {};
        
        // Extract custom metadata
        Object.entries(metadata).forEach(([key, value]) => {
          if (key.startsWith("meta_")) {
            memoryMetadata[key.slice(5)] = value;
          }
        });

        memories.push({
          id: results.ids[0][i],
          title: metadata.title || "",
          description: results.documents[0][i] || "",
          timestamp: new Date(metadata.timestamp),
          category: metadata.category,
          metadata: Object.keys(memoryMetadata).length > 0 ? memoryMetadata : undefined
        });
      }
    }
    return memories;
  }

  async getAllMemories(): Promise<Memory[]> {
    if (!this.initialized) await this.initialize();
    if (!this.collection) return [];

    const results = await this.collection.get();
    const memories: Memory[] = [];
    
    for (let i = 0; i < results.ids.length; i++) {
      const metadata = results.metadatas[i] as any;
      const memoryMetadata: Record<string, any> = {};
      
      Object.entries(metadata).forEach(([key, value]) => {
        if (key.startsWith("meta_")) {
          memoryMetadata[key.slice(5)] = value;
        }
      });

      memories.push({
        id: results.ids[i],
        title: metadata.title || "",
        description: results.documents[i] || "",
        timestamp: new Date(metadata.timestamp),
        category: metadata.category,
        metadata: Object.keys(memoryMetadata).length > 0 ? memoryMetadata : undefined
      });
    }
    return memories.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  async getMemory(memoryId: string): Promise<Memory | null> {
    if (!this.initialized) await this.initialize();
    if (!this.collection) return null;

    const results = await this.collection.get({
      ids: [memoryId],
    });

    if (results.ids.length > 0) {
      const metadata = results.metadatas[0] as any;
      const memoryMetadata: Record<string, any> = {};
      
      Object.entries(metadata).forEach(([key, value]) => {
        if (key.startsWith("meta_")) {
          memoryMetadata[key.slice(5)] = value;
        }
      });

      return {
        id: results.ids[0],
        title: metadata.title || "",
        description: results.documents[0] || "",
        timestamp: new Date(metadata.timestamp),
        category: metadata.category,
        metadata: Object.keys(memoryMetadata).length > 0 ? memoryMetadata : undefined
      };
    }
    return null;
  }

  async deleteMemory(memoryId: string): Promise<void> {
    if (!this.initialized) await this.initialize();
    if (!this.collection) return;

    await this.collection.delete({ ids: [memoryId] });
  }
}

class MemoryServiceManager implements IMemoryService {
  private localService = new LocalMemoryService();
  private chromaService = new ChromaDBService();

  private get activeService(): IMemoryService {
    const type = localAPIService.getMemoryStorageType();
    return type === "chroma" ? this.chromaService : this.localService;
  }

  async initialize(): Promise<void> {
    // Initialize both to be ready for switching
    await Promise.allSettled([
      this.localService.initialize(),
      this.chromaService.initialize()
    ]);
  }

  async saveMemory(memory: Memory): Promise<void> {
    await this.activeService.saveMemory(memory);
  }

  async searchMemories(query: string, limit?: number): Promise<Memory[]> {
    return await this.activeService.searchMemories(query, limit);
  }

  async getAllMemories(): Promise<Memory[]> {
    return await this.activeService.getAllMemories();
  }

  async getMemory(memoryId: string): Promise<Memory | null> {
    return await this.activeService.getMemory(memoryId);
  }

  async deleteMemory(memoryId: string): Promise<void> {
    await this.activeService.deleteMemory(memoryId);
  }
}

export const chromaMemoryService = new MemoryServiceManager();
