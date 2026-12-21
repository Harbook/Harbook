# API Reference

Harbook exposes a comprehensive RESTful API for programmatic access. All API routes are prefixed with `/api/v1/`.

## Authentication

Most endpoints require authentication. Include the session cookie or pass the JWT in the `Authorization: Bearer <token>` header.

## Rate Limiting

APIs are protected by rate limiting (e.g., 100 requests per minute per IP/user). Exceeding this returns a `429 Too Many Requests` status.

## Key Endpoints

### Content

- `GET /api/v1/articles` - List published articles (supports pagination, filtering).
- `POST /api/v1/editor/drafts` - Create a new draft.
- `POST /api/v1/publishing/publish` - Publish a draft as an article or book.

### Commerce

- `POST /api/v1/checkout` - Initiate a purchase session.
- `GET /api/v1/wallet/analytics` - Retrieve seller earnings and time-series data.

### Social

- `POST /api/v1/follows` - Follow or unfollow a user.
- `GET /api/v1/feed/trending` - Get trending posts based on engagement metrics.

### Admin

- `GET /api/v1/admin/users` - List all users (Admin only).
- `POST /api/v1/admin/bot/config` - Update Harbook Bot automation settings.

_For a complete list of endpoints, refer to the OpenAPI/Swagger specification (coming soon) or explore the `src/app/api/v1/` directory._
