# Harbook
<p align="center">
  <img src="public/logo-dark.svg" alt="Harbook Logo" width="180" />
</p>

<h1 align="center">Harbook</h1>

<p align="center">
  A comprehensive, multilingual publishing platform for independent authors, bloggers, and content creators.
</p>

A comprehensive, multilingual publishing platform for independent authors, bloggers, and content creators. Write, publish, sell, and grow your audience — all in one place.

[![CI](https://github.com/Harbook/Harbook/actions/workflows/ci.yml/badge.svg)](https://github.com/Harbook/Harbook/actions/workflows/ci.yml)
[![CD](https://github.com/Harbook/Harbook/actions/workflows/cd.yml/badge.svg)](https://github.com/Harbook/Harbook/actions/workflows/cd.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue.svg)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-14-black.svg)](https://nextjs.org/)

## 📖 Table of Contents

- [Features](#-features)
- [Live Demo](#-live-demo)
- [Getting Started](#-getting-started)
- [Documentation](#-documentation)
- [Contributing](#-contributing)
- [License](#-license)
- [Support](#-support)

## ✨ Features

### For Authors

- **Rich Text Editor**: Distraction-free writing with autosave, version history, and slash commands
- **AI Writing Assistant**: Get suggestions, rewrites, summaries, and title ideas (optional)
- **AI Cover Generation**: Create professional book covers with customizable styles and moods
- **Multi-Format Export**: Export to PDF, EPUB, and DOCX with full typesetting control
- **Book Publishing**: Organize content into chapters with progress tracking
- **Marketplace Integration**: Sell your work with customizable pricing
- **Analytics Dashboard**: Track views, engagement, and revenue in real-time
- **Wallet & Payouts**: Manage earnings and request payouts to your bank account

### For Readers

- **Beautiful Reading Experience**: Clean, distraction-free reading interface
- **Library Management**: Organize purchased and saved content
- **Reading Progress**: Track your progress across books and articles
- **Social Features**: Follow authors, like, comment, and bookmark
- **Multilingual Support**: Full RTL support for Arabic and other languages
- **Mobile Responsive**: Read on any device

### For Platform Administrators

- **Comprehensive Dashboard**: Monitor platform health and key metrics
- **User Management**: Manage users, roles, and permissions
- **Content Moderation**: Review reports and handle DMCA claims
- **Payment Gateway Management**: Configure multiple payment providers dynamically
- **Subscription Plans**: Create and manage subscription tiers with custom features
- **Currency Management**: Support multiple currencies with automatic conversion
- **Broadcast System**: Send announcements to users
- **Audit Logging**: Full audit trail for all administrative actions

### Platform Capabilities

- **Dynamic Configuration**: All platform settings configurable via admin UI
- **Multi-Tenancy Ready**: Architecture supports multiple independent instances
- **Scalable Architecture**: Built for growth with job queues and caching
- **Internationalization**: Full i18n support with RTL layouts
- **Accessibility**: WCAG 2.1 AA compliant
- **SEO Optimized**: Server-side rendering with structured data
- **Security First**: CSRF protection, rate limiting, input validation

## 🚀 Live Demo

Visit our live demo: [Harbook](https://harbook.vercel.app)


## 📦 Getting Started

Visit [Harbook](https://harbook.vercel.app)

See [docs/configuration.md](docs/configuration.md) for full configuration reference.

## 📚 Documentation

### User Guides

- **[Getting Started Guide](docs/user/getting-started.md)** - Quick start for new users
- **[Author Guide](docs/user/author-guide.md)** - Writing and publishing content
- **[Reader Guide](docs/user/reader-guide.md)** - Reading and library management
- **[Admin Guide](docs/user/admin-guide.md)** - Platform administration

### Technical Documentation

- **[Architecture Overview](docs/technical/architecture.md)** - System design and components
- **[API Reference](docs/technical/api-reference.md)** - REST API documentation
- **[Database Schema](docs/technical/database-schema.md)** - Database structure
- **[Deployment Guide](docs/technical/deployment.md)** - Production deployment
- **[Security](docs/technical/security.md)** - Security practices and policies

### Development

- **[Contributing Guide](CONTRIBUTING.md)** - How to contribute
- **[Code of Conduct](CODE_OF_CONDUCT.md)** - Community guidelines
- **[Development Setup](docs/development/setup.md)** - Local development environment
- **[Testing Guide](docs/development/testing.md)** - Testing practices

## 🛠️ Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript 5
- **Database**: PostgreSQL 15 + Prisma ORM
- **UI**: Tailwind CSS + shadcn/ui
- **State Management**: React Query
- **Authentication**: JWT + Sessions
- **File Storage**: Cloudinary / AWS S3
- **Payments**: Stripe / PayPal / Custom webhooks
- **AI**: OpenAI / Anthropic / Hugging Face
- **Email**: Resend / Brevo / SMTP
- **PDF Generation**: WeasyPrint + pdf-lib
- **Deployment**: Vercel / Docker

## 🎯 Use Cases

- **Independent Authors**: Publish and sell books directly to readers
- **Bloggers**: Monetize premium content with subscriptions
- **Educators**: Create and sell courses or educational content
- **Publishers**: Manage multiple authors and publications
- **Communities**: Build member-only content platforms
- **Magazines**: Publish periodic issues with subscription models

## 🔒 Security

Security is a top priority. We implement:

- CSRF protection on all forms
- Rate limiting on sensitive endpoints
- Input validation and sanitization
- SQL injection prevention (Prisma ORM)
- XSS protection
- Secure password hashing (bcrypt)
- JWT token rotation
- Encrypted credentials storage
- Audit logging for sensitive operations

**Found a security vulnerability?** Please report it responsibly via our [Security Policy](SECURITY.md).

## 🌍 Internationalization

Full support for:
- **English** (en) - Left-to-right
- **Arabic** (ar) - Right-to-left

Adding new languages is straightforward. See [docs/i18n.md](docs/i18n.md).

## ♿ Accessibility

We strive for WCAG 2.1 AA compliance:
- Keyboard navigation
- Screen reader support
- High contrast mode
- Reduced motion support
- Semantic HTML
- ARIA labels

## 📊 Performance

- **Lighthouse Score**: 95+ across all metrics
- **Core Web Vitals**: Optimized for good CWV scores
- **Caching**: Multi-layer caching strategy
- **CDN Ready**: Static assets optimized for CDN delivery
- **Lazy Loading**: Images and components loaded on demand

## 🧪 Testing

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run E2E tests
npm run test:e2e

# Run in watch mode
npm run test:watch
```

## 📝 Changelog

See [CHANGELOG.md](CHANGELOG.md) for detailed release notes.

## 🤝 Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

### Quick Contribution Guide

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Make your changes
4. Run tests: `npm test`
5. Commit: `git commit -m 'feat: add amazing feature'`
6. Push: `git push origin feature/amazing-feature`
7. Open a Pull Request

### Contributors

Thanks to all our contributors! 🙏

<a href="https://github.com/Harbook/Harbook/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Harbook/Harbook" />
</a>

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [Next.js](https://nextjs.org/) - The React framework
- [Prisma](https://www.prisma.io/) - Next-generation ORM
- [Tailwind CSS](https://tailwindcss.com/) - Utility-first CSS
- [shadcn/ui](https://ui.shadcn.com/) - Beautiful UI components
- [Vercel](https://vercel.com/) - Deployment platform

## 📞 Support

- **Documentation**: [docs.Harbook.dev](https://docs.Harbook.dev)
- **Discussions**: [GitHub Discussions](https://github.com/Harbook/Harbook/discussions)
- **Issues**: [GitHub Issues](https://github.com/Harbook/Harbook/issues)
- **Email**: yourharboo@gmail.com
- **Discord**: [Join our Discord](https://discord.gg/Harbook)

## 🌟 Star History

[![Star History Chart](https://api.star-history.com/svg?repos=Harbook/Harbook&type=Date)](https://star-history.com/#Harbook/Harbook&Date)

---

If you find this project useful, please consider giving it a ⭐️