import { paginationQuerySchema, z } from "@/server/core/validation";
import { TITLE_MAX_LENGTH } from "@/config/constants";
import { APPLICATION_STATUSES } from "@/config/collaboration";

const tiptapDocument = z.record(z.unknown());

export const referenceSchema = z.object({
  label: z.string().trim().min(1).max(120),
  url: z.string().url().max(500),
});

const referenceList = z.array(referenceSchema).max(10);

const proposalInput = z.object({
  title: z.string().trim().min(3).max(TITLE_MAX_LENGTH),
  content: tiptapDocument,
  outline: z.string().trim().max(4000).nullish(),
  note: z.string().trim().max(300).optional(),
});

export const createApplicationSchema = z.object({
  opportunityId: z.string().min(1).max(64),
  roleId: z.string().min(1).max(64).nullish(),
  message: z.string().trim().min(20).max(2000),
  proposedContribution: z.string().trim().min(20).max(2000),
  experience: z.string().trim().max(2000).nullish(),
  proposedChapterTitle: z.string().trim().max(TITLE_MAX_LENGTH).nullish(),
  references: referenceList.default([]),
  proposal: proposalInput.optional(),
  submit: z.boolean().default(false),
});

export const updateApplicationSchema = z.object({
  roleId: z.string().min(1).max(64).nullish(),
  message: z.string().trim().min(20).max(2000).optional(),
  proposedContribution: z.string().trim().min(20).max(2000).optional(),
  experience: z.string().trim().max(2000).nullish(),
  proposedChapterTitle: z.string().trim().max(TITLE_MAX_LENGTH).nullish(),
  references: referenceList.optional(),
});

export const addProposalSchema = proposalInput;

export const attachAssetSchema = z.object({
  assetId: z.string().min(1).max(64),
  label: z.string().trim().max(120).optional(),
});

export const listApplicationsSchema = paginationQuerySchema.extend({
  status: z.enum(APPLICATION_STATUSES).optional(),
});

export const listInboxSchema = paginationQuerySchema.extend({
  status: z.enum(APPLICATION_STATUSES).optional(),
  roleId: z.string().min(1).max(64).optional(),
});
