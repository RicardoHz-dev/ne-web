"use client";

import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";

type SelectOption = { value: string; label: string };
interface StyledSelectProps {
  id: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function StyledSelect({ id, value, options, onChange, placeholder = "Seleccionar opción", disabled = false }: StyledSelectProps) {
  return (
    <Select.Root value={value} onValueChange={onChange} disabled={disabled}>
      <Select.Trigger id={id} className="ne-select-trigger" aria-label={placeholder}>
        <Select.Value placeholder={placeholder} />
        <Select.Icon className="ne-select-icon"><ChevronDown size={16} /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="ne-select-content" position="popper" sideOffset={6} collisionPadding={12} align="start">
          <Select.ScrollUpButton className="ne-select-scroll"><ChevronUp size={15} /></Select.ScrollUpButton>
          <Select.Viewport className="ne-select-viewport">
            {options.map((option) => (
              <Select.Item key={option.value} value={option.value} className="ne-select-item">
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="ne-select-indicator"><Check size={15} /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="ne-select-scroll"><ChevronDown size={15} /></Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
