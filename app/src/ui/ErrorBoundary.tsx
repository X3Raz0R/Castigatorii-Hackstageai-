import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** Rendered instead of the crashed subtree. `retry` remounts it. */
  fallback: (retry: () => void, error: Error) => ReactNode;
  /** For logs: which part of the app this guards. */
  name?: string;
}

interface State {
  error: Error | null;
  /** Bumped on retry so the subtree remounts from scratch. */
  attempt: number;
}

/** Keeps one feature's crash from blanking the whole app (many hands wrote this in 12 hours). */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  state: State = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(`[nibi] ${this.props.name ?? 'component'} crashed`, error, info.componentStack);
  }

  retry = (): void => {
    this.setState((s) => ({ error: null, attempt: s.attempt + 1 }));
  };

  render(): ReactNode {
    if (this.state.error) return this.props.fallback(this.retry, this.state.error);
    return <div key={this.state.attempt} style={{ display: 'contents' }}>{this.props.children}</div>;
  }
}
