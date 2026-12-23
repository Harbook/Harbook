# Architecture Overview

Harbook is built on a modern, scalable, and secure architecture designed for high performance and developer experience.

## High-Level Design

- **Frontend**: Next.js 14 (App Router) with React Server Components (RSC) for optimal SEO and initial load performance.
- **Styling**: Tailwind CSS combined with `shadcn/ui` for a consistent, accessible, and beautiful design system.
- **Backend**: Next.js API Routes acting as a BFF (Backend for Frontend), handling business logic, validation, and orchestration.
- **Database**: PostgreSQL managed via Prisma ORM, ensuring type-safe database queries and easy migrations.
- **Caching & State**: React Query for client-side state management and server-side caching strategies.

## Key Components

1. **Authentication**: JWT-based authentication with secure HTTP-only cookies, refresh token rotation, and optional 2FA.
2. **Job Queue**: An outbox pattern combined with cron jobs (via Vercel Cron or external workers) for reliable background tasks (e.g., email dispatch, feed fanout).
3. **File Storage**: Abstracted storage layer supporting Cloudinary (for optimized images) and AWS S3/Cloudflare R2 (for documents and exports).
4. **AI Integration**: Modular AI service supporting multiple providers (Hugging Face, Anthropic, OpenAI) with fallback mechanisms and rate limiting.

## Scalability

- Stateless API design allows horizontal scaling.
- Database indexes are optimized for common read patterns (e.g., `[status, publishedAt]`).
- Heavy operations (like PDF generation via WeasyPrint) are offloaded to dedicated serverless functions or external services.
