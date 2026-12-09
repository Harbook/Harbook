"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Sparkles, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedbackDialog } from "./feedback-dialog";

interface SuggestButtonProps {
  suggestionId: string;
  onClick?: () => void;
  showFeedback?: boolean;
}

export function SuggestButton({ suggestionId, onClick, showFeedback = true }: SuggestButtonProps) {
  const t = useTranslations("ai");
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <>
      <div className="flex items-center gap-2">
        <Button onClick={onClick} size="sm" variant="outline">
          <Sparkles className="me-1.5 h-4 w-4" />
          {t("useSuggestion")}
        </Button>
        {showFeedback && (
          <Button
            onClick={() => setFeedbackOpen(true)}
            size="sm"
            variant="ghost"
            title={t("giveFeedback")}
          >
            <MessageSquare className="h-4 w-4" />
          </Button>
        )}
      </div>

      <FeedbackDialog
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        suggestionId={suggestionId}
      />
    </>
  );
}
