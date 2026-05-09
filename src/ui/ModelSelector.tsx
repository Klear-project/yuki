import type { SelectOption } from "@opentui/core";
import type { APIModel } from "../types/index.js";
import { theme } from "./theme.js";

interface ModelSelectorProps {
  models: APIModel[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  isLoading?: boolean;
  focused?: boolean;
}

export function ModelSelector({
  models,
  selectedModel,
  onSelectModel,
  isLoading = false,
  focused = false,
}: ModelSelectorProps) {
  if (isLoading) {
    return (
      <box
        borderStyle="rounded"
        padding={1}
        backgroundColor={theme.background}
        borderColor={theme.border}
        width="100%"
      >
        <text fg={theme.primary}>⟳ Loading models from local API...</text>
      </box>
    );
  }

  if (models.length === 0) {
    return (
      <box
        borderStyle="rounded"
        padding={1}
        backgroundColor={theme.background}
        borderColor={theme.error}
        width="100%"
      >
        <text fg={theme.error}>
          ✗ No models found at http://localhost:4141/v1/models
        </text>
      </box>
    );
  }

  const options = models.map((m) => ({
    name: m.id,
    description: `Provider: ${m.owned_by}`,
    value: m.id,
  }));

  const selectedIndex = models.findIndex((m) => m.id === selectedModel);

  return (
    <box
      flexDirection="column"
      borderStyle="rounded"
      padding={1}
      gap={0}
      backgroundColor={theme.background}
      borderColor={focused ? theme.primary : theme.border}
      width="100%"
      title="🧠 Model"
      titleAlignment="left"
    >
      <select
        options={options}
        selectedIndex={selectedIndex >= 0 ? selectedIndex : 0}
        onChange={(_index: number, option: SelectOption | null) =>
          option && onSelectModel(option.value as string)
        }
        focused={focused}
        width="100%"
        height={Math.min(models.length, 3)}
        showDescription={false}
        selectedBackgroundColor={theme.selection}
        selectedTextColor={theme.primary}
        focusedBackgroundColor={theme.background}
      />
      {!focused && (
        <box marginTop={1}>
          <text fg={theme.secondary}>Press TAB to switch</text>
        </box>
      )}
    </box>
  );
}
