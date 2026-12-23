"use client";

import { useParams } from "next/navigation";
import { EditorCanvas } from "@/components/editor/editor-canvas";

/**
 * CHANGE (published-editing): dedicated route for editing the PUBLISHED
 * version of a book/article. The id here is the Book/Article id (not a draft
 * id). The backend hydrates the linked draft from the live published content,
 * so the editor always opens with what readers actually see.
 */
export default function PublishedEditorPage() {
  const { id } = useParams<{ id: string }>();
  return <EditorCanvas draftId={id} published />;
}
