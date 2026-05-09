import { tool } from "ai";
import { z } from "zod";
import fs from "fs/promises";
import fsSync from "fs";
import readline from "readline";
import path from "path";
import { exec } from "child_process";
import { promisify } from "util";
import axios from "axios";
import * as cheerio from "cheerio";
import TurndownService from "turndown";
import { chromaMemoryService } from "./chromaMemory.js";

import { replace } from "../utils/replacer.js";
import { ttsService } from "./tts.js";

const execPromise = promisify(exec);

const turndownService = new TurndownService({
  headingStyle: "atx",
  hr: "---",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  emDelimiter: "*",
});
turndownService.remove(["script", "style", "meta", "link", "noscript", "iframe"]);

function resolvePath(filePath: string): string {
  if (!filePath) return process.cwd();
  if (filePath.startsWith("~")) {
    return path.join(process.env.HOME || process.env.USERPROFILE || "", filePath.slice(1));
  }
  return path.resolve(filePath);
}

export const tools = {
  /**
   * Memory Management
   */
  delete_memory: tool({
    description: "Delete a specific memory by its ID. You must provide the correct memoryId.",
    inputSchema: z.object({
      memoryId: z.string().optional().describe("The unique ID of the memory to delete"),
      id: z.string().optional().describe("Alternative field for memory ID")
    }),
    execute: async (args) => {
      const memoryId = args.memoryId || args.id;
      if (!memoryId) return { success: false, error: "No memory ID provided." };
      
      try {
        await chromaMemoryService.deleteMemory(memoryId);
        return { success: true, message: `Memory ${memoryId} deleted.` };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },
  }),

  fetch_memories: tool({
    description: "List all stored memories with their unique IDs and titles. Use get_memory with the 'memoryId' to see full content.",
    inputSchema: z.object({}),
    execute: async () => {
      try {
        const memories = await chromaMemoryService.getAllMemories();
        return {
          count: memories.length,
          memories: memories.map((m: any) => ({
            id: m.id,
            title: m.title,
            timestamp: m.timestamp
          }))
        };
      } catch (error: any) {
        return { error: `Failed to fetch memories: ${error.message}` };
      }
    },
  }),

  get_memory: tool({
    description: "Retrieve the full content (description) of a specific memory by its unique memoryId",
    inputSchema: z.object({
      memoryId: z.string().optional().describe("The unique ID of the memory to retrieve"),
      id: z.string().optional().describe("Alternative field for memory ID")
    }),
    execute: async (args) => {
      const memoryId = args.memoryId || args.id;
      if (!memoryId) return { error: "No memory ID provided. Please provide 'memoryId'." };

      try {
        const memory = await chromaMemoryService.getMemory(memoryId);
        
        if (!memory) return { error: `Memory with ID ${memoryId} not found.` };
        
        return {
          id: memory.id,
          title: memory.title,
          description: memory.description,
          timestamp: memory.timestamp,
          category: memory.category,
          metadata: memory.metadata
        };
      } catch (error: any) {
        return { error: `Failed to retrieve memory: ${error.message}` };
      }
    },
  }),

  search_memories: tool({
    description: "Search for relevant memories using a semantic query. Returns the most similar facts from persistent storage.",
    inputSchema: z.object({
      query: z.string().describe("The natural language search query"),
      limit: z.number().optional().default(5).describe("Maximum number of results to return")
    }),
    execute: async ({ query, limit = 5 }) => {
      try {
        const memories = await chromaMemoryService.searchMemories(query, limit);
        return {
          count: memories.length,
          memories: memories.map((m: any) => ({
            id: m.id,
            title: m.title,
            description: m.description,
            timestamp: m.timestamp,
            category: m.category
          }))
        };
      } catch (error: any) {
        return { error: `Search failed: ${error.message}` };
      }
    },
  }),

  /**
   * System Info
   */
  get_system_info: tool({
    description: "Get the current system date and time",
    inputSchema: z.object({}),
    execute: async () => ({
      dateTime: new Date().toLocaleString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  }),

  /**
   * Web Tools
   */
  web_scrape: tool({
    description: "Fetch and extract content from a specific URL. Best for reading a single known page in clean Markdown format.",
    inputSchema: z.object({
      url: z.string().url().describe("The URL to scrape"),
    }),
    execute: async ({ url }) => {
      try {
        const response = await axios.get(url, {
          headers: {
            "User-Agent": "YukiAI/1.0 (Mozilla/5.0)",
          },
          timeout: 15000,
        });
        const $ = cheerio.load(response.data);
        
        // Remove noise
        $("nav, footer, header, script, style, .ads, .sidebar").remove();
        
        const title = $("title").text() || url;
        const html = $("body").html() || "";
        const markdown = turndownService.turndown(html);
        
        return {
          title,
          content: markdown.substring(0, 15000), // Larger limit for markdown
          url,
        };
      } catch (error: any) {
        return { error: `Failed to scrape ${url}: ${error.message}` };
      }
    },
  }),

  web_fetch: tool({
    description: "Fetch a URL and return content in markdown, html, or text. Use this when you need specific formatting or to read page source.",
    inputSchema: z.object({
      url: z.string().url().describe("The URL to fetch"),
      format: z.enum(["markdown", "html", "text"]).optional().default("markdown").describe("Output format"),
    }),
    execute: async ({ url, format = "markdown" }) => {
      try {
        const response = await axios.get(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.7"
          },
          timeout: 20000,
        });

        const contentType = String(response.headers["content-type"] || "");
        
        if (format === "html") return { url, content: response.data };
        
        if (contentType.includes("text/html")) {
          if (format === "markdown") {
            return { url, content: turndownService.turndown(response.data) };
          } else {
            const $ = cheerio.load(response.data);
            $("script, style").remove();
            return { url, content: $("body").text().replace(/\s+/g, " ").trim() };
          }
        }
        
        return { url, content: String(response.data) };
      } catch (error: any) {
        return { error: `Fetch failed: ${error.message}` };
      }
    },
  }),

  wikipedia_lookup: tool({
    description: "Search Wikipedia for a topic and get a summary",
    inputSchema: z.object({
      query: z.string().describe("The topic to search for"),
    }),
    execute: async ({ query }) => {
      try {
        const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*`;
        const searchRes = await axios.get(searchUrl);
        const pageId = searchRes.data.query.search[0]?.pageid;

        if (!pageId) return { error: "No Wikipedia page found for this query." };

        const summaryUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro&explaintext&pageids=${pageId}&format=json&origin=*`;
        const summaryRes = await axios.get(summaryUrl);
        const extract = summaryRes.data.query.pages[pageId].extract;

        return {
          title: searchRes.data.query.search[0].title,
          summary: extract,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(searchRes.data.query.search[0].title)}`,
        };
      } catch (error: any) {
        return { error: `Wikipedia lookup failed: ${error.message}` };
      }
    },
  }),

  web_search: tool({
    description: `Search the web using Exa AI. BEST FOR: Real-time info, news, and finding multiple relevant sources. 
- Use this BEFORE web_fetch if you don't have a specific URL yet.
- Current year is ${new Date().getFullYear()}.`,
    inputSchema: z.object({
      query: z.string().describe("The search query"),
      numResults: z.number().optional().describe("Number of search results to return (default: 8)"),
      type: z.enum(["auto", "fast", "deep"]).optional().describe("Search type: 'auto' (balanced), 'fast' (quick), 'deep' (comprehensive)"),
      livecrawl: z.enum(["fallback", "preferred"]).optional().describe("Live crawl mode: 'fallback' (cached content prioritized), 'preferred' (live crawling prioritized)"),
      contextMaxCharacters: z.number().optional().describe("Maximum characters for context string (default: 10000)")
    }),
    execute: async (params) => {
      const exaApiKey = process.env.EXA_API_KEY;
      const url = exaApiKey 
        ? `https://mcp.exa.ai/mcp?exaApiKey=${encodeURIComponent(exaApiKey)}`
        : "https://mcp.exa.ai/mcp";

      try {
        const response = await axios.post(url, {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "web_search_exa",
            arguments: {
              query: params.query,
              type: params.type || "auto",
              numResults: params.numResults || 8,
              livecrawl: params.livecrawl || "fallback",
              contextMaxCharacters: params.contextMaxCharacters || 10000,
            }
          }
        }, {
          headers: {
            "Accept": "application/json, text/event-stream"
          },
          responseType: "text" // Exa often returns SSE strings even on POST
        });

        const body = response.data;
        
        if (typeof body === 'string') {
          for (const line of body.split("\n")) {
            if (line.startsWith("data: ")) {
              try {
                const data = JSON.parse(line.substring(6));
                if (data.result?.content?.[0]?.text) {
                  return {
                    query: params.query,
                    results: data.result.content[0].text
                  };
                }
              } catch (e) {
                // Ignore parse errors for incomplete lines
              }
            }
          }
        }

        // Fallback for standard JSON response
        const parsedData = typeof body === 'string' ? JSON.parse(body) : body;
        if (parsedData?.result?.content?.[0]?.text) {
          return {
            query: params.query,
            results: parsedData.result.content[0].text
          };
        }

        return { error: "No search results found or unexpected response format." };
      } catch (error: any) {
        return { error: `Web search failed: ${error.message}` };
      }
    },
  }),

  /**
   * Filesystem Tools
   */
  read_file: tool({
    description: "Read the contents of a local file or directory. Supports line-based pagination for large files. Handles ~ for home directory.",
    inputSchema: z.object({
      path: z.string().describe("Path to the file or directory"),
      offset: z.number().optional().describe("The line number to start reading from (1-indexed)"),
      limit: z.number().optional().describe("The maximum number of lines to read (defaults to 2000)")
    }),
    execute: async ({ path: rawPath, offset = 1, limit = 2000 }) => {
      const filePath = resolvePath(rawPath);
      
      try {
        const stats = await fs.stat(filePath);
        
        if (stats.isDirectory()) {
          const entries = await fs.readdir(filePath, { withFileTypes: true });
          const sortedEntries = entries.sort((a, b) => {
            if (a.isDirectory() && !b.isDirectory()) return -1;
            if (!a.isDirectory() && b.isDirectory()) return 1;
            return a.name.localeCompare(b.name);
          });

          const startIdx = Math.max(0, offset - 1);
          const sliced = sortedEntries.slice(startIdx, startIdx + limit);
          
          return {
            type: "directory",
            path: filePath,
            entries: sliced.map(e => ({
              name: e.name,
              type: e.isDirectory() ? "directory" : "file"
            })),
            total: entries.length,
            truncated: startIdx + limit < entries.length
          };
        }

        // Use streaming for files to be memory efficient with large files
        const fileStream = fsSync.createReadStream(filePath, { encoding: "utf-8" });
        const rl = readline.createInterface({
          input: fileStream,
          crlfDelay: Infinity
        });

        const startLine = Math.max(1, offset);
        const endLine = startLine + limit - 1;
        const slicedLines: string[] = [];
        let currentLine = 0;
        let isTruncated = false;

        for await (const line of rl) {
          currentLine++;
          if (currentLine >= startLine && currentLine <= endLine) {
            slicedLines.push(`${currentLine}: ${line}`);
          }
          if (currentLine > endLine) {
            isTruncated = true;
            rl.close();
            fileStream.destroy();
            break;
          }
        }

        return {
          type: "file",
          path: filePath,
          content: slicedLines.join("\n"),
          totalLinesKnown: currentLine,
          range: { start: startLine, end: Math.min(currentLine, endLine) },
          truncated: isTruncated
        };
      } catch (error: any) {
        let message = error.message;
        if (error.code === "ENOENT") {
          message = `File or directory not found: ${rawPath}`;
        } else if (error.message.includes("statx")) {
          message = `Path invalid or inaccessible: ${rawPath}`;
        }
        return { error: `Read failed: ${message}` };
      }
    },
  }),

  list_files: tool({
    description: "List files matching a glob-like pattern, sorted by modification time (newest first). Supports ~ for home directory.",
    inputSchema: z.object({
      directory: z.string().optional().describe("The directory to search in (defaults to current)"),
      pattern: z.string().optional().describe("Glob pattern (e.g., '*.ts'). Uses 'find' syntax."),
      limit: z.number().optional().describe("Maximum number of files to return (default 100)")
    }),
    execute: async ({ directory = ".", pattern = "*", limit = 100 }) => {
      const resolvedDir = resolvePath(directory);
      try {
        // Using shell 'find' for high performance and mtime sorting
        const command = `find ${resolvedDir} -maxdepth 2 -name "${pattern}" -not -path '*/.*' -printf '%T@ %p\\n' | sort -rn | head -n ${limit} | cut -d' ' -f2-`;
        const { stdout, stderr } = await execPromise(command);
        if (stderr) return { error: stderr };
        
        const files = stdout.split("\n").filter(Boolean);
        return {
          directory: resolvedDir,
          pattern,
          count: files.length,
          files
        };
      } catch (error: any) {
        return { error: `List failed: ${error.message}` };
      }
    },
  }),

  glob: tool({
    description: "Deep search for files using patterns (e.g., 'src/**/*.ts'). Fast and git-aware.",
    inputSchema: z.object({
      pattern: z.string().describe("Glob pattern or file name (e.g., '**/*.css' or 'App.tsx')"),
      directory: z.string().optional().describe("Root directory for search (defaults to current)"),
    }),
    execute: async ({ pattern, directory = "." }) => {
      const resolvedDir = resolvePath(directory);
      try {
        // Prefer 'fd' as it is much faster and respects .gitignore
        let command = `fd --type f --glob "${pattern}" "${resolvedDir}" --max-results 100`;
        
        // If the pattern doesn't look like a complex glob, try a simple search
        if (!pattern.includes("*") && !pattern.includes("/")) {
           command = `fd --type f "${pattern}" "${resolvedDir}" --max-results 100`;
        }

        let { stdout, stderr } = await execPromise(command).catch(async (_err) => {
          // Fallback to find if fd is not behaving or not found (though we checked it exists)
          const findPattern = pattern.includes("/") ? pattern : `*/${pattern}`;
          const fallbackCmd = `find ${resolvedDir} -name "node_modules" -prune -o -path "${path.join(resolvedDir, findPattern)}" -not -path '*/.*' -print | head -n 100`;
          return await execPromise(fallbackCmd);
        });

        if (stderr && !stdout) return { error: stderr };
        
        const files = stdout.split("\n").filter(Boolean);
        return {
          pattern,
          directory: resolvedDir,
          count: files.length,
          files
        };
      } catch (error: any) {
        return { error: `Glob failed: ${error.message}` };
      }
    },
  }),

  grep_search: tool({
    description: "Search for a regex pattern in file contents, sorted by modification time (newest first). Supports ~ for home directory.",
    inputSchema: z.object({
      pattern: z.string().describe("The regex pattern to search for"),
      directory: z.string().optional().describe("The directory to search in (defaults to current)"),
      include: z.string().optional().describe("File pattern to include (e.g., '*.ts')"),
      limit: z.number().optional().describe("Maximum number of matches to return (default 100)")
    }),
    execute: async ({ pattern, directory = ".", include, limit = 100 }) => {
      const resolvedDir = resolvePath(directory);
      try {
        let command = `grep -rIlE "${pattern}" ${resolvedDir}`;
        if (include) command = `find ${resolvedDir} -name "${include}" -print0 | xargs -0 grep -lE "${pattern}"`;
        
        // Add mtime sorting
        command = `${command} | xargs -r stat -c '%Y %n' | sort -rn | head -n ${limit} | cut -d' ' -f2- | xargs -r grep -nH "${pattern}"`;
        
        const { stdout, stderr } = await execPromise(command);
        if (stderr && !stdout) return { error: stderr };
        
        const matches = stdout.split("\n").filter(Boolean).map(line => {
          const [file, lineNo, ...textParts] = line.split(":");
          return {
            file,
            line: parseInt(lineNo),
            text: textParts.join(":").trim()
          };
        });

        return {
          pattern,
          count: matches.length,
          matches
        };
      } catch (error: any) {
        if (error.code === 1) return { pattern, count: 0, matches: [] }; // No matches found
        return { error: `Search failed: ${error.message}` };
      }
    },
  }),

  write_file: tool({
    description: "Write content to a local file. Overwrites the file if it exists. Supports ~ for home directory.",
    inputSchema: z.object({
      filePath: z.string().describe("Path to the file"),
      content: z.string().describe("Content to write"),
    }),
    execute: async ({ filePath: rawPath, content }) => {
      const filePath = resolvePath(rawPath);
      try {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, content, "utf-8");
        return { success: true, message: `File written to ${filePath}` };
      } catch (error: any) {
        return { error: `Write failed: ${error.message}` };
      }
    },
  }),

  edit_file: tool({
    description: "Edit an existing file by replacing a specific string with a new string. Supports ~ for home directory.",
    inputSchema: z.object({
      filePath: z.string().describe("Path to the file to modify"),
      oldString: z.string().describe("The text currently in the file that you want to replace"),
      newString: z.string().describe("The new text to replace it with"),
      replaceAll: z.boolean().optional().describe("If true, replaces all occurrences. Default is false.")
    }),
    execute: async ({ filePath: rawPath, oldString, newString, replaceAll = false }) => {
      const filePath = resolvePath(rawPath);
      try {
        const content = await fs.readFile(filePath, "utf-8");
        const updatedContent = replace(content, oldString, newString, replaceAll);
        await fs.writeFile(filePath, updatedContent, "utf-8");
        return { success: true, message: `Successfully updated ${filePath}` };
      } catch (error: any) {
        return { success: false, error: error.message };
      }
    },
  }),

  apply_patch: tool({
    description: `Apply multiple file operations (Add, Delete, Update) in a single patch block.
Format:
*** Begin Patch
*** Add File: <path>
+<content>
*** Update File: <path>
[*** Move to: <new_path>]
@@ <old_text_context>
-<old_text>
+<new_text>
*** Delete File: <path>
*** End Patch`,
    inputSchema: z.object({
      patchText: z.string().describe("The full patch text with Begin/End Patch markers"),
    }),
    execute: async ({ patchText }) => {
      const lines = patchText.split("\n");
      let inPatch = false;
      const results: string[] = [];
      
      let currentFile: string | null = null;
      let currentType: "add" | "update" | "delete" | null = null;
      let currentOld: string[] = [];
      let currentNew: string[] = [];
      let movePath: string | null = null;

      const flush = async () => {
        if (!currentFile || !currentType) return;
        const filePath = resolvePath(currentFile);
        
        try {
          if (currentType === "add") {
            await fs.mkdir(path.dirname(filePath), { recursive: true });
            await fs.writeFile(filePath, currentNew.join("\n"), "utf-8");
            results.push(`A ${currentFile}`);
          } else if (currentType === "delete") {
            await fs.unlink(filePath);
            results.push(`D ${currentFile}`);
          } else if (currentType === "update") {
            const content = await fs.readFile(filePath, "utf-8");
            const oldStr = currentOld.join("\n");
            const newStr = currentNew.join("\n");
            const updated = replace(content, oldStr, newStr, false);
            
            if (movePath) {
              const newFilePath = resolvePath(movePath);
              await fs.mkdir(path.dirname(newFilePath), { recursive: true });
              await fs.writeFile(newFilePath, updated, "utf-8");
              await fs.unlink(filePath);
              results.push(`M ${currentFile} -> ${movePath}`);
            } else {
              await fs.writeFile(filePath, updated, "utf-8");
              results.push(`M ${currentFile}`);
            }
          }
        } catch (e: any) {
          results.push(`F ${currentFile}: ${e.message}`);
        }
        
        currentFile = null;
        currentType = null;
        currentOld = [];
        currentNew = [];
        movePath = null;
      };

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trimEnd();
        if (line === "*** Begin Patch") { inPatch = true; continue; }
        if (line === "*** End Patch") { await flush(); inPatch = false; break; }
        if (!inPatch) continue;

        if (line.startsWith("*** Add File: ")) {
          await flush();
          currentFile = line.substring(14).trim();
          currentType = "add";
        } else if (line.startsWith("*** Update File: ")) {
          await flush();
          currentFile = line.substring(17).trim();
          currentType = "update";
        } else if (line.startsWith("*** Delete File: ")) {
          await flush();
          currentFile = line.substring(17).trim();
          currentType = "delete";
        } else if (line.startsWith("*** Move to: ")) {
          movePath = line.substring(13).trim();
        } else if (line.startsWith("-") && currentType === "update") {
          currentOld.push(line.substring(1));
        } else if (line.startsWith("+")) {
          currentNew.push(line.substring(1));
        } else if (line.startsWith("@@")) {
          // Context marker, ignore for now as our replace() uses string matching
        }
      }
return {
  summary: results.join("\n"),
  success: !results.some(r => r.startsWith("F "))
};
},
}),

run_shell_command: tool({
  description: "Execute a shell command (dangerous, use with care)",
  inputSchema: z.object({
    command: z.string().describe("The bash command to run"),
  }),
  execute: async ({ command }) => {
    try {
      const { stdout, stderr } = await execPromise(command);
      return { stdout, stderr };
    } catch (error: any) {
      return { error: error.message };
    }
  },
}),

/**
 * TTS Tools
 */
speak: tool({
  description: "Convert text to speech using Kokoro-82M. Returns audio status.",
  inputSchema: z.object({
    text: z.string().describe("The text to convert to speech"),
    voice: z.string().optional().describe("Voice to use (default: 'af_heart')"),
    speed: z.number().optional().describe("Speech speed (default: 1.0)"),
    lang: z.string().optional().describe("Language code (default: 'en-us')"),
  }),
  execute: async (args) => {
    try {
      const result = await ttsService.generateSpeech(args.text, {
        voice: args.voice,
        speed: args.speed,
        lang: args.lang
      });
      await ttsService.playAudio(result.audio_base64);
      return { success: true, message: "Speech generated and played." };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  },
}),

list_voices: tool({
  description: "List available Kokoro TTS voices and their accents.",
  inputSchema: z.object({}),
  execute: async () => {
    return {
      voices: [
        { id: "af_heart", accent: "American Female", description: "Default warm voice" },
        { id: "af_bella", accent: "American Female", description: "" },
        { id: "af_nicole", accent: "American Female", description: "" },
        { id: "af_sky", accent: "American Female", description: "" },
        { id: "am_adam", accent: "American Male", description: "" },
        { id: "am_michael", accent: "American Male", description: "" },
        { id: "bf_isabella", accent: "British Female", description: "" },
        { id: "bf_emma", accent: "British Female", description: "" },
        { id: "bm_george", accent: "British Male", description: "" },
        { id: "bm_lewis", accent: "British Male", description: "" }
      ]
    };
  },
}),
};
