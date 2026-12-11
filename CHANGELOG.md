# Changelog

All notable changes to Harbook will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-26

### 🎉 Initial Release

#### Added

**Core Platform**

- Full-featured publishing platform for articles and books
- Rich text editor with Tiptap, autosave, and version history
- AI-powered writing assistant (optional, configurable)
- AI cover generation with customizable styles
- Multi-format export (PDF, EPUB, DOCX)
- Print-ready PDF generation with WeasyPrint

**Content Management**

- Article publishing with categories, tags, and SEO
- Book publishing with chapter organization
- Draft management with auto-save
- Content versioning and history
- Cover image upload and management

**Marketplace & Monetization**

- Dynamic payment gateway configuration
- Support for Stripe, PayPal, and custom webhooks
- Manual payment processing option
- Product listings with customizable pricing
- Shopping cart and checkout flow
- Order management and refunds
- Platform commission configuration

**Wallet & Payouts**

- Seller wallet system
- Transaction ledger with full history
- Payout requests and approval workflow
- Stripe Connect integration
- Multi-currency support
- Automatic commission calculation

**User Management**

- User registration and authentication
- OAuth providers (Google, GitHub)
- Two-factor authentication (2FA)
- Role-based access control (RBAC)
- User profiles and avatars
- Account settings management

**Social Features**

- Follow/unfollow authors
- Like and bookmark content
- Comment system with threading
- Real-time notifications
- Activity feed
- User mentions

**Admin Panel**

- Comprehensive admin dashboard
- User management and moderation
- Content moderation and reports
- DMCA claim handling
- Payment gateway configuration
- Subscription plan management
- Currency management
- Platform settings
- Audit logging
- Broadcast announcements

**Analytics**

- Author analytics dashboard
- Revenue tracking and reporting
- Views, likes, and engagement metrics
- Top-performing content analysis
- Earnings visualization with charts

**Internationalization**

- Full i18n support (English, Arabic)
- RTL layout support
- Dynamic language switching
- Localized dates, numbers, and currencies

**Technical Features**

- Server-side rendering (SSR) with Next.js
- API routes with rate limiting
- Database migrations with Prisma
- Job queue system
- Cron job scheduling
- Webhook handling
- File upload and storage
- Email notifications
- Real-time updates via SSE

**Security**

- JWT authentication with refresh tokens
- CSRF protection
- Rate limiting
- Input validation and sanitization
- Encrypted credentials storage
- Audit logging
- Secure password hashing

**Developer Experience**

- TypeScript throughout
- ESLint and Prettier configuration
- Comprehensive test suite
- GitHub Actions CI/CD
- Docker support
- Detailed documentation

#### Performance

- Optimized database queries
- Efficient caching strategy
- Lazy loading and code splitting
- Image optimization
- CDN-ready architecture

#### Accessibility

- WCAG 2.1 AA compliance
- Keyboard navigation
- Screen reader support
- High contrast mode
- Reduced motion support

### Changed

- N/A (initial release)

### Deprecated

- N/A (initial release)

### Removed

- N/A (initial release)

### Fixed

- N/A (initial release)

### Security

- Implemented comprehensive security measures (see SECURITY.md)

---

## [Unreleased]

### Planned for v1.1.0

- [ ] Email newsletter system
- [ ] Advanced search with filters
- [ ] Content recommendations
- [ ] Mobile apps (iOS/Android)
- [ ] API for third-party integrations
- [ ] Advanced analytics dashboard
- [ ] Collaborative editing
- [ ] Content scheduling

### Under Consideration

- [ ] Podcast support
- [ ] Video content
- [ ] Course creation
- [ ] Community forums
- [ ] Affiliate program
- [ ] White-label solution

---

## Versioning Policy

We follow [Semantic Versioning](https://semver.org/):

- **MAJOR** version for incompatible API changes
- **MINOR** version for backwards-compatible functionality
- **PATCH** version for backwards-compatible bug fixes

## Migration Guides

- [v0.x to v1.0 Migration Guide](docs/migrations/v0-to-v1.md)

## Support Policy

- **Current version** (1.x): Full support with security and bug fixes
- **Previous minor** (1.x-1): Security fixes only
- **Older versions**: No support, upgrade recommended

---

For detailed information about each release, see the [GitHub Releases](https://github.com/Harbook/Harbook/releases) page.
