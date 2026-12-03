# Testing Guide

Harbook maintains a robust testing strategy to ensure reliability and prevent regressions.

## Testing Stack

- **Unit & Integration**: [Vitest](https://vitest.dev/)
- **End-to-End (E2E)**: [Playwright](https://playwright.dev/)
- **API Testing**: Supertest (via Vitest)

## Running Tests

```bash
# Run all unit and integration tests
npm test

# Run tests with coverage report
npm run test:coverage

# Run E2E tests (requires a running dev server or preview build)
npm run test:e2e

# Run tests in watch mode during development
npm run test:watch
```

## Writing Tests

- **Unit Tests**: Place them in a `__tests__` folder adjacent to the module, or in `src/__tests__/`.
- **E2E Tests**: Place them in the `tests/e2e/` directory. Use Playwright's `test.describe` and `test.expect` for clear, readable scenarios.
- **Mocking**: Use `vi.mock()` in Vitest to mock external services like AI providers, email senders, or payment gateways.

## CI/CD Integration

All tests are automatically run on every Pull Request via GitHub Actions. PRs will be blocked if tests fail or if code coverage drops below the defined threshold.
