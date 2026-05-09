import axios from "axios";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import os from "os";

const execPromise = promisify(exec);

export interface TTSOptions {
  voice?: string;
  speed?: number;
  lang?: string;
}

class TTSService {
  private apiUrl = "http://localhost:8888";

  /**
   * Generate audio from text and return base64 encoded WAV data
   */
  async generateSpeech(text: string, options: TTSOptions = {}): Promise<{ audio_base64: string; format: string }> {
    try {
      const response = await axios.post(this.apiUrl, {
        text,
        voice: options.voice || "af_heart",
        speed: options.speed || 1.0,
        lang: options.lang || "en-us"
      });

      return response.data;
    } catch (error) {
      console.error("TTS generation error:", error);
      throw new Error("Failed to generate speech.");
    }
  }

  /**
   * Play audio using mpv
   */
  async playAudio(base64Data: string): Promise<void> {
    const tempDir = os.tmpdir();
    const tempFile = path.join(tempDir, `yuki_speech_${Date.now()}.wav`);
    
    try {
      // Decode base64 and write to temp file
      const buffer = Buffer.from(base64Data, 'base64');
      await fs.writeFile(tempFile, buffer);
      
      await execPromise(`mpv --no-video --really-quiet "${tempFile}"`);
      
      // Clean up
      await fs.unlink(tempFile);
    } catch (error) {
      console.error("[TTS] Playback error:", error);
      // Try to clean up even on error
      try { await fs.unlink(tempFile); } catch {}
    }
  }
}

export const ttsService = new TTSService();
