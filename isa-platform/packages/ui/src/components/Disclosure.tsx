import { Collapsible } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { Chevron } from './icons';

/**
 * Shows and hides a panel. This is the layout transition: the height change animates only for users who have
 * not asked for reduced motion (see components.css), and the open and closed states are correct without it.
 */
export function Disclosure({
  summary,
  children,
  defaultOpen = false,
}: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // The panel's content is not rendered until it is first opened. Behind every chart sits its full table; on the
  // risk screen that is thousands of rows, rebuilt on every filter change for a panel nobody had opened.
  const [opened, setOpened] = useState(defaultOpen);
  return (
    <Collapsible.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setOpened(true);
      }}
    >
      <Collapsible.Trigger className="isa-disclosure__trigger">
        <span className="card-title">{summary}</span>
        <Chevron className="isa-disclosure__chevron" />
      </Collapsible.Trigger>
      {/* forceMount keeps the panel in the DOM so its height can transition. Closed, it is inert and hidden:
          a panel of zero height is still in the tab order and the accessibility tree unless it is taken out. */}
      <Collapsible.Content forceMount className="isa-disclosure__panel">
        <div className="isa-disclosure__inner" inert={!open}>
          {opened ? children : null}
        </div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
