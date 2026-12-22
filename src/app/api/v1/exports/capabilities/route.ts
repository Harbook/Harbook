import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { checkPdfService, pdfEngineAvailable } from "@/server/formatting/pdf.service";
import { env } from "@/config/env";

/** Engine readiness for the export panel — no secrets are exposed. */
export const GET = withApi(
  async () => {
    const pdf = await checkPdfService();
    return ok({
      capabilities: {
        pdf: { ...pdf, engines: pdfEngineAvailable() },
        formats: ["PDF", "EPUB", "DOCX"],
        defaults: { pageSize: env.PDF_PAGE_SIZE, marginMm: env.PDF_MARGIN_MM },
      },
    });
  },
  { auth: true, permissions: ["export:use"] },
);
