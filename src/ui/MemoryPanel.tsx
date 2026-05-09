import { useState, useEffect } from "react";
import type { Memory } from "../types/index.js";
import { theme } from "./theme.js";

interface MemoryPanelProps {
  memories: Memory[];
  isLoading?: boolean;
  width?: number | "auto" | `${number}%`;
  newMemoryIds?: string[];
}

export function MemoryPanel({
  memories,
  isLoading = false,
  width = 40,
  newMemoryIds = [],
}: MemoryPanelProps) {
  const [activeHighlights, setActiveHighlights] = useState<Set<string>>(new Set());

  // Handle temporary highlighting of new memories
  useEffect(() => {
    if (newMemoryIds.length === 0) return undefined;

    setActiveHighlights(prev => {
      const next = new Set(prev);
      newMemoryIds.forEach(id => next.add(id));
      return next;
    });

    const timer = setTimeout(() => {
      setActiveHighlights(prev => {
        const next = new Set(prev);
        newMemoryIds.forEach(id => next.delete(id));
        return next;
      });
    }, 10000);

    return () => clearTimeout(timer);
  }, [newMemoryIds]);

  if (isLoading) {
    return (
      <box
        borderStyle="rounded"
        padding={1}
        backgroundColor={theme.background}
        borderColor={theme.border}
        width={width}
      >
        <text fg={theme.primary}>⟳ Loading memories...</text>
      </box>
    );
  }

  return (
    <scrollbox
      borderStyle="rounded"
      padding={1}
      backgroundColor={theme.background}
      borderColor={theme.border}
      width={width}
      title="📚 Memories"
      titleAlignment="left"
    >
      <box flexDirection="column" gap={0} width="100%">
        {memories.length === 0 ? (
          <text fg={theme.secondary}>No memories yet...</text>
        ) : (
          memories.map((memory) => (
            <text 
              key={memory.id} 
              fg={activeHighlights.has(memory.id) ? "#00FF00" : theme.foreground}
              attributes={activeHighlights.has(memory.id) ? 1 : 0}
            >
              • {memory.title}
            </text>
          ))
        )}
      </box>
    </scrollbox>
  );
}
