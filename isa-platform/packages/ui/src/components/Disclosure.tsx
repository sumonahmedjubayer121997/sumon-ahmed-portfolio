import { Collapsible } from 'radix-ui';
import type { ReactNode } from 'react';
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
  return (
    <Collapsible.Root defaultOpen={defaultOpen}>
      <Collapsible.Trigger className="isa-disclosure__trigger">
        <span className="card-title">{summary}</span>
        <Chevron className="isa-disclosure__chevron" />
      </Collapsible.Trigger>
      {/* forceMount keeps the panel in the DOM so its height can transition; hidden content is inert. */}
      <Collapsible.Content forceMount className="isa-disclosure__panel">
        <div className="isa-disclosure__inner">{children}</div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
