"use client";

import { Switch } from "@/components/ui";
import { SettingsRow } from "./settings-row";

export interface SettingsToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange(checked: boolean): void;
  disabled?: boolean;
}

export function SettingsToggle({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
}: SettingsToggleProps) {
  return (
    <SettingsRow
      label={label}
      description={description}
      control={
        <div className="flex justify-start sm:justify-end">
          <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
        </div>
      }
    />
  );
}
