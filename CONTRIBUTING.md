# Contributing to Universal Publishing

Thank you for your interest in contributing to Universal Publishing! This document provides guidelines and information for contributors.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Process](#development-process)
- [Submitting Changes](#submitting-changes)
- [Coding Standards](#coding-standards)
- [Testing](#testing)
- [Documentation](#documentation)
- [Community](#community)

## Code of Conduct

This project adheres to a Code of Conduct that all contributors are expected to follow. Please read [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before contributing.

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- PostgreSQL 15+
- Git

### Local Development Setup

1. **Fork and Clone**
   ```bash
   git clone https://github.com/Harbook/Harbook.git
   cd Harbook
   ```

2. **Install Dependencies**
   ```bash
   npm install
   ```

3. **Environment Setup**
   ```bash
   cp .env.example .env
   # Edit .env with your local configuration
   ```

4. **Database Setup**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```

5. **Start Development Server**
   ```bash
   npm run dev
   ```

6. **Verify Setup**
   - Visit http://localhost:3000
   - Run `npm run check-env` to verify configuration

## Development Process

### Branch Naming Convention

- `feature/description` - New features
- `fix/description` - Bug fixes
- `docs/description` - Documentation updates
- `refactor/description` - Code refactoring
- `test/description` - Test additions
- `chore/description` - Maintenance tasks

### Commit Message Format

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body]

[optional footer(s)]
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `perf`: Performance improvements
- `test`: Adding or updating tests
- `chore`: Maintenance tasks
- `ci`: CI/CD changes

**Examples:**
```
feat(editor): add autosave functionality
fix(auth): resolve token refresh race condition
docs(readme): update installation instructions
```

### Pull Request Process

1. Create a feature branch from `main`
2. Make your changes
3. Add/update tests as needed
4. Ensure all tests pass: `npm test`
5. Ensure linting passes: `npm run lint`
6. Ensure type checking passes: `npm run typecheck`
7. Commit your changes with proper commit messages
8. Push to your fork
9. Open a Pull Request

## Submitting Changes

### Pull Request Guidelines

- Fill out the PR template completely
- Link related issues
- Include screenshots/videos for UI changes
- Ensure CI checks pass
- Request review from appropriate reviewers
- Respond to review comments promptly

### Review Process

1. **Automated Checks**: CI must pass (lint, typecheck, tests)
2. **Code Review**: At least one maintainer must approve
3. **Documentation**: Update docs if needed
4. **Merge**: Maintainer will merge when approved

## Coding Standards

### TypeScript

- Use TypeScript strict mode
- Prefer interfaces over types for object shapes
- Use explicit return types for functions
- Avoid `any` type
- Use optional chaining and nullish coalescing

### React/Next.js

- Use functional components with hooks
- Prefer server components when possible
- Use `useTranslations` for i18n
- Follow React best practices
- Use React Query for data fetching

### Code Style

- Use Prettier for formatting (configured in `.prettierrc`)
- Use ESLint for linting (configured in `.eslintrc.js`)
- Follow existing code patterns
- Write self-documenting code
- Add comments for complex logic

### Naming Conventions

- **Files**: kebab-case (`user-service.ts`)
- **Components**: PascalCase (`UserProfile.tsx`)
- **Functions/Variables**: camelCase (`getUserProfile`)
- **Constants**: UPPER_SNAKE_CASE (`MAX_RETRY_COUNT`)
- **Types/Interfaces**: PascalCase (`UserProfile`)

## Testing

### Test Types

1. **Unit Tests**: Test individual functions/components
2. **Integration Tests**: Test feature workflows
3. **E2E Tests**: Test complete user journeys

### Running Tests

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run specific test file
npx vitest tests/unit/example.test.ts

# Run in watch mode
npm run test:watch
```

### Writing Tests

- Write tests for new features
- Update tests for modified code
- Aim for >80% coverage
- Test edge cases and error paths
- Use descriptive test names

## Documentation

### Types of Documentation

1. **Code Comments**: Inline documentation
2. **README**: Project overview and setup
3. **API Docs**: Endpoint documentation
4. **User Guides**: How-to documentation
5. **Architecture Docs**: System design documentation

### Documentation Guidelines

- Keep documentation up-to-date with code
- Use clear, concise language
- Include code examples
- Add diagrams for complex concepts
- Review docs as part of PR review

## Community

### Getting Help

- **Discussions**: Use GitHub Discussions for questions
- **Issues**: Use GitHub Issues for bugs and features
- **Discord**: Join our Discord server for real-time chat
- **Email**: contact@example.com for private inquiries

### Reporting Bugs

- Use the bug report template
- Include reproduction steps
- Provide environment details
- Add screenshots if applicable
- Check existing issues first

### Suggesting Features

- Use the feature request template
- Describe the problem and solution
- Explain the benefits
- Provide use cases
- Check existing requests first

## Recognition

Contributors will be:
- Listed in CONTRIBUTORS.md
- Mentioned in release notes
- Credited in commit messages
- Invited to contributor channels

## Questions?

If you have questions about contributing, please:
1. Check existing documentation
2. Search existing issues/discussions
3. Open a new discussion
4. Contact maintainers

Thank you for contributing to Universal Publishing! 🚀