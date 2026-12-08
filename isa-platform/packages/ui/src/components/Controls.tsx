import { Tabs as RadixTabs, ToggleGroup, Tooltip as RadixTooltip } from 'radix-ui';
import type { ReactNode } from 'react';

export interface SegmentedControlProps<V extends string> {
  /** Required: the control has no visible label of its own. */
  label: string;
  options: readonly { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
}

/**
 * A single choice from a short set: 1M / 3M / 6M / 1Y / ALL. Radix supplies the keyboard behaviour (arrow
 * keys, roving focus). Selecting the active option again keeps it selected rather than clearing it.
 */
export function SegmentedControl<V extends string>({ label, options, value, onChange }: SegmentedControlProps<V>) {
  return (
    <ToggleGroup.Root
      type="single"
      className="isa-segmented"
      aria-label={label}
      value={value}
      onValueChange={(v: string) => {
        if (v) onChange(v as V);
      }}
    >
      {options.map((o) => (
        <ToggleGroup.Item key={o.value} value={o.value} className="isa-segmented__item">
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export interface TabsProps {
  label: string;
  tabs: readonly { value: string; label: string; content: ReactNode }[];
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
}

/** Navigation within a view. */
export function Tabs({ label, tabs, defaultValue, value, onValueChange }: TabsProps) {
  return (
    <RadixTabs.Root
      defaultValue={defaultValue ?? tabs[0]?.value}
      {...(value !== undefined ? { value } : {})}
      {...(onValueChange ? { onValueChange } : {})}
    >
      <RadixTabs.List className="isa-tabs__list" aria-label={label}>
        {tabs.map((t) => (
          <RadixTabs.Trigger key={t.value} value={t.value} className="isa-tabs__trigger">
            {t.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {tabs.map((t) => (
        <RadixTabs.Content key={t.value} value={t.value} className="isa-tabs__content">
          {t.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}

/** A filter that is on or off. aria-pressed tells assistive technology which. */
export function Chip({
  pressed,
  onPressedChange,
  disabled = false,
  children,
}: {
  pressed: boolean;
  onPressedChange: (p: boolean) => void;
  /** For a choice that is full, such as a fourth series already chosen: shown, but not pressable. */
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="isa-chip"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => onPressedChange(!pressed)}
    >
      {children}
    </button>
  );
}

/** Extra detail on hover or focus, such as the exact value behind a shortened figure. */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <RadixTooltip.Provider delayDuration={150}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content className="isa-tooltip" sideOffset={6} collisionPadding={8}>
            {content}
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
