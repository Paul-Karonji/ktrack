# Contributing to KTrack

Thank you for your interest in contributing to KTrack! We welcome contributions from developers, election integrity researchers, and security analysts.

---

## Code of Conduct

KTrack is dedicated to providing a welcoming and harassment-free experience for everyone. Please be respectful and constructive in all discussions, issues, and pull requests.

---

## Development Workflow

### 1. Set up
Follow the [README quick start](README.md#quick-start-development). Use Node.js 22+
and pnpm 12.

### 2. Before opening a pull request
```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
```
Tests use a throwaway database; never point them at real data.

## Rules that matter here
- Counting changes need a test in `apps/api/test/integration`.
- Every new route is private unless marked `@Public()`; public responses never
  name observers.
- Schema changes are Prisma migrations. New tables need row level security and,
  if they are records, immutability triggers.
- Never commit secrets, `.env` files, real observer data or notes about where and
  how you personally deploy the project, including in tests.

## Commits
Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`,
`test:`, `docs:`, `refactor:`, `chore:`.
