import { StoryViewerModal } from "@/components/stories/story-viewer-modal";

export default async function StoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StoryViewerModal storyId={id} />;
}