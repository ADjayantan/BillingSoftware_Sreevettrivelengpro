'use client';

import { Component, type ReactNode } from 'react';

/**
 * Shows `fallback` when what is inside could not load or broke. Durga's screens load just after their
 * page (load-screen.tsx); offline before their first use on a device they cannot, and one line says so.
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
