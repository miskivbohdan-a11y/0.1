import { Component, type ReactNode } from 'react';
import { Button, Notice } from './ui';

/** Keeps the menu usable when a page fails. Leaving a page also stops its camera or microphone. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Notice tone="problem" title="This page stopped working">
        <p>The microphone and camera are off. Your settings are safe.</p>
        <Button compact onClick={() => this.setState({ failed: false })}>
          Open the page again
        </Button>
      </Notice>
    );
  }
}
