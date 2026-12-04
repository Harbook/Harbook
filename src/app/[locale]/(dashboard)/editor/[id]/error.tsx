"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export interface EditorErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Segment-level error boundary for the editor.
 *
 * Without this file, a render error inside any editor child (publish dialog,
 * media picker, AI panel) escalates to the root global-error boundary and
 * unmounts the whole application. Keeping the failure local lets the author
 * retry without losing the page.
 *
 * Strings are intentionally plain English: an error boundary must stay usable
 * even when a provider further up the tree is unavailable.
 */
export default function EditorError({ error, reset }: EditorErrorProps) {
  useEffect(() => {
    console.error("[editor] segment error", error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md space-y-4 py-16 text-center">
      <h2 className="text-lg font-semibold">Something went wrong in the editor</h2>
      <p className="text-sm text-muted-foreground">{error.message}</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
