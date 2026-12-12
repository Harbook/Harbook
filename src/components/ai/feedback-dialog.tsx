"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ThumbsUp, ThumbsDown, X } from "lucide-react";
import { api } from "@/lib/api-client";
// import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Textarea } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";

interface FeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  suggestionId: string;
}

export function FeedbackDialog({ open, onOpenChange, suggestionId }: FeedbackDialogProps) {
  const t = useTranslations("ai");
  const tCommon = useTranslations("common");
  const toast = useToast();

  const [rating, setRating] = useState<"good" | "bad" | null>(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!rating) return;

    setSubmitting(true);
    try {
      await api.post("/ai/feedback", {
        suggestionId,
        rating: rating === "good" ? 1 : -1,
        comment: comment || undefined,
      });
      toast.success(t("feedbackSubmitted"));
      onOpenChange(false);
      setRating(null);
      setComment("");
    } catch (err) {
      const message = err instanceof Error ? err.message : tCommon("error");
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("feedbackTitle")}</DialogTitle>
          <Button
            variant="ghost"
            size="icon"
            className="absolute end-4 top-4"
            onClick={() => onOpenChange(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>

        <div className="space-y-4 pt-4">
          <div className="flex gap-3">
            <Button
              variant={rating === "good" ? "default" : "outline"}
              size="lg"
              className="flex-1"
              onClick={() => setRating("good")}
            >
              <ThumbsUp className="me-2 h-5 w-5" />
              {t("good")}
            </Button>
            <Button
              variant={rating === "bad" ? "destructive" : "outline"}
              size="lg"
              className="flex-1"
              onClick={() => setRating("bad")}
            >
              <ThumbsDown className="me-2 h-5 w-5" />
              {t("bad")}
            </Button>
          </div>

          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t("commentPlaceholder")}
            rows={4}
          />

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button onClick={handleSubmit} disabled={!rating || submitting}>
              {submitting ? tCommon("submitting") : tCommon("submit")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
