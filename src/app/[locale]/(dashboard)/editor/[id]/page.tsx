"use client";

import { useParams } from "next/navigation";
import { EditorCanvas } from "@/components/editor/editor-canvas";

/**
 * CHANGE (published-editing): thin route wrapper. All canvas logic now lives
 * in the shared EditorCanvas component.
 */
export default function EditorCanvasPage() {
  const { id } = useParams<{ id: string }>();
  return <EditorCanvas draftId={id} />;
}
