import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, "../../.env") });

const envSchema = z.object({
  LOCAL_API_URL: z.string().url().default("http://localhost:4141/v1"),
  LOCAL_API_KEY: z.string().default(""),
  OPENAI_API_KEY: z.string().default(""),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  CHROMA_DB_PATH: z.string().default("./data/memories"),
  CHROMA_API_URL: z.string().url().default("http://localhost:8000"),
  MEMORY_STORAGE_TYPE: z.enum(["local", "chroma"]).default("chroma"),
  DEBUG: z
    .preprocess((val) => val === "true", z.boolean())
    .default(false),
  LOG_LEVEL: z.string().default("info"),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("❌ Invalid environment variables:");
  result.error.issues.forEach((issue) => {
    console.error(`   - ${issue.path.join(".")}: ${issue.message}`);
  });
  process.exit(1);
}

const validatedEnv = result.data;

export const config = {
  // Local API Configuration
  localApiUrl: validatedEnv.LOCAL_API_URL,
  localApiKey: validatedEnv.LOCAL_API_KEY,

  // OpenAI Configuration
  openaiApiKey: validatedEnv.OPENAI_API_KEY,
  openaiModel: validatedEnv.OPENAI_MODEL,

  // ChromaDB Configuration
  chromaDbPath: validatedEnv.CHROMA_DB_PATH,
  chromaApiUrl: validatedEnv.CHROMA_API_URL,
  memoryStorageType: validatedEnv.MEMORY_STORAGE_TYPE,

  // Application Settings
  debug: validatedEnv.DEBUG,
  logLevel: validatedEnv.LOG_LEVEL,
  contextFilePath: "./data/context/context.txt",
  settingsFilePath: "./data/settings.json",
};

// Validate required configuration (kept for backwards compatibility if needed, but schema handles it)
export function validateConfig(): void {
  // The schema parsing above already handles validation and will exit if invalid.
}
