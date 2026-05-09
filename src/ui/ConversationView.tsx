import { memo } from "react";
import { SyntaxStyle } from "@opentui/core";
import type { Message } from "../types/index.js";
import { theme } from "./theme.js";

interface ConversationViewProps {
  messages: Message[];
  isStreaming?: boolean;
}

const baseSyntaxStyle = SyntaxStyle.fromStyles({
  default: { fg: theme.foreground },
  "markup.heading": { bold: true, fg: "#58A6FF" },
  "markup.bold": { bold: true, fg: theme.primary },
  "markup.italic": { italic: true },
  "markup.list": { fg: "#FF7B72" },
  "markup.raw": { fg: "#A5D6FF" }, // code
});

const MessageItem = memo(({ msg }: { msg: Message }) => {
  if (msg.role === "tool") {
    let summary = "Tool output";
    let icon = "⚙";
    try {
      const parsed = JSON.parse(msg.content);
      if (parsed.error) {
        summary = `Error: ${parsed.error}`;
        icon = "❌";
      } else if (parsed.success && parsed.message) {
        summary = parsed.message;
        icon = "✅";
      } else if (Array.isArray(parsed.memories)) {
        summary = `Fetched ${parsed.memories.length} memories`;
        icon = "📚";
      } else if (parsed.title) {
        summary = `Scraped: ${parsed.title}`;
        icon = "🌐";
      } else if (parsed.query) {
        summary = `Searched: ${parsed.query}`;
        icon = "🔍";
      } else if (parsed.path) {
        summary = `Read: ${parsed.path}`;
        icon = "📄";
      } else if (parsed.stdout !== undefined) {
        summary = `Command executed`;
        icon = "💻";
      } else if (parsed.message && (parsed.message.includes("Speech") || parsed.message.includes("speech"))) {
        summary = `Spoken: ${parsed.message}`;
        icon = "🔊";
      } else {
        summary = "Tool executed successfully";
        icon = "✅";
      }
    } catch (e) {
      summary = msg.content.substring(0, 50) + "...";
    }

    return (
      <box paddingLeft={2} paddingTop={0} paddingBottom={0} marginBottom={1}>
        <text fg={theme.secondary}>└─ {icon} {summary}</text>
      </box>
    );
  }

  if (msg.role === "assistant" && msg.tool_calls && msg.tool_calls.length > 0) {
    return (
      <box flexDirection="column" width="100%" padding={1} backgroundColor={theme.aiMsgBg}>
        {msg.content && (
          <markdown
            content={msg.content}
            syntaxStyle={baseSyntaxStyle}
            width="100%"
          />
        )}
        {msg.tool_calls.map((tc: any, i: number) => (
          <box key={i} paddingLeft={1}>
            <text fg={theme.primary}>⚡ Calling {tc.function.name}...</text>
          </box>
        ))}
      </box>
    );
  }

  if (msg.role === "system" && msg.content.startsWith("🔧")) {
    return null;
  }

  return (
    <box
      flexDirection="column"
      gap={0}
      width="100%"
      padding={1}
      backgroundColor={msg.role === "user" ? theme.userMsgBg : msg.role === "system" ? theme.systemMsgBg : theme.aiMsgBg}
      borderColor={theme.border}
    >
      <text fg={msg.role === "user" ? theme.primary : msg.role === "system" ? theme.secondary : "#00ccff"} attributes={1}>
        {msg.role === "user" ? "▶ YOU" : msg.role === "system" ? "⚙ SYSTEM" : "◆ YUKI"}
      </text>
      <markdown
        content={msg.content || ""}
        syntaxStyle={baseSyntaxStyle}
        width="100%"
      />
    </box>
  );
});

export function ConversationView({
  messages,
  isStreaming = false,
}: ConversationViewProps) {
  if (messages.length === 0) {
    return (
      <box
        borderStyle="rounded"
        padding={1}
        backgroundColor={theme.background}
        borderColor={theme.border}
        width="100%"
        flexGrow={1}
        title="Conversation"
      >
        <text fg={theme.secondary}>
          Welcome to Yuki! Start typing to begin a conversation.
        </text>
      </box>
    );
  }

  return (
    <scrollbox
      borderStyle="rounded"
      padding={1}
      backgroundColor={theme.background}
      borderColor={theme.border}
      width="100%"
      flexGrow={1}
      title="Conversation"
      stickyScroll={true}
      stickyStart="bottom"
    >
      <box flexDirection="column" gap={0} width="100%">
        {messages.map((msg, idx) => (
          <MessageItem 
            key={idx} 
            msg={msg} 
          />
        ))}
        {isStreaming && (
          <box padding={1}>
            <text fg={theme.primary}>⟳ Yuki is thinking...</text>
          </box>
        )}
      </box>
    </scrollbox>
  );
}
