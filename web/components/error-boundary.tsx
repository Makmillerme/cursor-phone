"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { logClientError } from "@/lib/client-log";

type Props = {
  name: string;
  children: ReactNode;
  label?: string;
};

type State = { error: Error | null };

export class TabErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logClientError(`boundary:${this.props.name}`, error, { url: info.componentStack?.slice(0, 500) });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
        <p className="text-sm font-medium">{this.props.label || this.props.name}</p>
        <p className="max-w-sm wrap-anywhere text-xs text-muted-foreground">{this.state.error.message}</p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => this.setState({ error: null })}
        >
          Retry
        </Button>
      </div>
    );
  }
}
