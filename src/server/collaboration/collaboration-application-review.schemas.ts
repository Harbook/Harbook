import { z } from "@/server/core/validation";
import { APPLICATION_DECISIONS } from "@/config/collaboration";

/**
 * CHANGES_REQUESTED and INFO_REQUESTED must carry public feedback, otherwise
 * the applicant has no way to know what to fix.
 */
export const submitApplicationReviewSchema = z
  .object({
    decision: z.enum(APPLICATION_DECISIONS),
    note: z.string().trim().max(2000).optional(),
    feedback: z.string().trim().max(2000).optional(),
  })
  .refine(
    (value) =>
      !["CHANGES_REQUESTED", "INFO_REQUESTED"].includes(value.decision) ||
      Boolean(value.feedback && value.feedback.trim().length >= 10),
    { message: "Public feedback of at least 10 characters is required for this decision" },
  );

export const createApplicationNoteSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const assignApplicationReviewerSchema = z.object({
  userId: z.string().min(1).max(64),
});
