import { theme } from "./theme.js";

interface StatusLineProps {
  model: string;
  memoryCount: number;
  isStreaming: boolean;
  cwd: string;
}

export function StatusLine({ model, memoryCount, isStreaming, cwd }: StatusLineProps) {
  return (
    <box
      flexDirection="row"
      width="100%"
      padding={0}
      paddingLeft={1}
      paddingRight={1}
      backgroundColor={theme.selection}
      gap={2}
    >
      <box flexDirection="row" gap={1}>
        <text fg={theme.primary}>◈</text>
        <text fg={theme.foreground}>{model || "No model selected"}</text>
      </box>

      <box flexDirection="row" gap={1}>
        <text fg={theme.secondary}>|</text>
        <text fg={theme.primary}>📚</text>
        <text fg={theme.foreground}>{memoryCount} Memories</text>
      </box>

      <box flexDirection="row" gap={1} flexGrow={1}>
        <text fg={theme.secondary}>|</text>
        <text fg={theme.secondary}>📁</text>
        <text fg={theme.foreground}>{cwd}</text>
      </box>

      {isStreaming && (
        <box flexDirection="row" gap={1}>
          <text fg={theme.primary}>⟳</text>
          <text fg={theme.primary} attributes={1}>THINKING</text>
        </box>
      )}

      <box flexDirection="row" gap={2}>
        <text fg={theme.secondary}>[TAB] Focus</text>
      </box>
    </box>
  );
}
