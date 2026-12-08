import { Card, ErrorState } from '@isa/ui';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../lib/monitoring';

interface Props {
  /** The card's label, so the failure names which panel broke. */
  label: string;
  children: ReactNode;
}

/**
 * One error boundary per card (guide chapter 17). Partial failure looks partial: a panel that throws shows its
 * own failure in place among the working ones, never a blank page and never a silently missing panel, which
 * would look like, say, a portfolio with no risk.
 */
export class CardBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.label}] failed to render`, error, info.componentStack);
    reportError(error, this.props.label);
  }

  override render() {
    if (this.state.error) {
      return (
        <Card as="section" aria-label={this.props.label}>
          <span className="micro">{this.props.label}</span>
          <ErrorState title="This panel failed to display" message={this.state.error.message} />
        </Card>
      );
    }
    return this.props.children;
  }
}
