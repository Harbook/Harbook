# Security Practices

Security is a foundational pillar of Harbook. We employ defense-in-depth strategies to protect user data and platform integrity.

## 1. Authentication & Session Management

- Passwords are hashed using `bcrypt` with a cost factor of 12.
- JWTs are short-lived, paired with secure, HTTP-only, SameSite cookie refresh tokens.
- Session revocation is supported (e.g., "Log out of all devices").

## 2. Input Validation & Sanitization

- All API inputs are strictly validated using **Zod** schemas.
- Rich text content is sanitized to prevent XSS (Cross-Site Scripting) before rendering.

## 3. Database Security

- **Prisma ORM** inherently protects against SQL Injection.
- Sensitive gateway credentials are encrypted at rest using AES-256-GCM before being stored in the database.

## 4. Infrastructure Security

- **Rate Limiting**: Applied to sensitive endpoints (login, password reset, publishing) to prevent brute-force and DoS attacks.
- **CSRF Protection**: Built-in protections for state-changing requests.
- **CSP (Content Security Policy)**: Configured to restrict resource loading to trusted domains.

## Reporting a Vulnerability

We encourage responsible disclosure. If you discover a security issue, please refer to our [Security Policy](../../SECURITY.md) for instructions on how to report it securely.
