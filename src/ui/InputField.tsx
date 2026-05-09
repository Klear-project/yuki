import { theme } from "./theme.js";

interface InputFieldProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  placeholder?: string;
  focused?: boolean;
}

export function InputField({
  value,
  onChange,
  onSubmit,
  disabled,
  placeholder = "Type your message...",
  focused = false,
}: InputFieldProps) {
  return (
    <box
      flexDirection="column"
      width="100%"
      gap={0}
      borderStyle="rounded"
      padding={1}
      backgroundColor={theme.background}
      borderColor={focused ? theme.primary : theme.border}
      title="Input"
      titleAlignment="left"
    >
      <input
        placeholder={placeholder}
        width="100%"
        value={value}
        onInput={onChange}
        onSubmit={onSubmit}
        focused={focused && !disabled}
        textColor={theme.foreground}
        cursorColor={theme.primary}
      />
      <box marginTop={1}>
        <text fg={theme.secondary}>
          {disabled
            ? "Processing..."
            : focused
            ? "Press ENTER to send"
            : "Press TAB to focus"}
        </text>
      </box>
    </box>
  );
}
