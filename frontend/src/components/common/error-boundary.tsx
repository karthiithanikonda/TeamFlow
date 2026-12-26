import { Component, type ReactNode } from 'react';
import { ErrorState } from './states';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    console.error(error);
  }
  override render() {
    return this.state.failed ? <ErrorState error={new Error('This page could not be shown.')} onRetry={() => location.reload()} /> : this.props.children;
  }
}
