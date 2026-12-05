'use client';

import { Component, type ReactNode } from 'react';

/**
 * Shows `fallback` when what is inside could not load or broke. The Classic screens load only where
 * they show; offline before their first use on a PC they cannot, and the new look opens instead.
 */
export class LoadOrElse extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
