import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { App } from "./ui/App.js";
import { config, validateConfig } from "./config/index.js";

async function main() {
  try {
    validateConfig();

    // Create the CLI renderer
    const renderer = await createCliRenderer({
      exitOnCtrlC: true,
    });

    // Create and render the app
    const root = createRoot(renderer);
    root.render(<App />);

    if (config.debug) {
      console.error("Yuki initialized successfully");
      console.error(`Local API: ${config.localApiUrl}`);
      console.error(`OpenAI Model: ${config.openaiModel}`);
      console.error(`Memory DB: ${config.chromaDbPath}`);
    }
  } catch (error) {
    console.error("Failed to start Yuki:", error);
    process.exit(1);
  }
}

main();
