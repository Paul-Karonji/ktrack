# Contributing to VoteWatch

Thank you for your interest in contributing to VoteWatch! We welcome contributions from developers, election integrity researchers, and security analysts.

---

## Code of Conduct

VoteWatch is dedicated to providing a welcoming and harassment-free experience for everyone. Please be respectful and constructive in all discussions, issues, and pull requests.

---

## Development Workflow

### 1. Prerequisites
- **Node.js**: `v20.x` or higher
- **npm**: `v10.x` or higher
- **PostgreSQL**: `v15.x` or higher (local or managed, e.g., Supabase / Neon)
- **Cloudflare R2**: Bucket and API tokens for media uploads

### 2. Fork and Clone
```bash
git clone https://github.com/your-username/votewatch.git
cd votewatch
```

### 3. Install Dependencies
```bash
npm install
```

### 4. Setup Environment
```bash
cp .env.example .env
# Edit .env with your PostgreSQL and Cloudflare R2 credentials
```

### 5. Initialize Database
```bash
npm run prisma:generate --workspace=@votewatch/api
npm run prisma:push --workspace=@votewatch/api
npm run seed --workspace=@votewatch/api
```

### 6. Run Development Servers
```bash
npm run dev
```
- Web Application: `http://localhost:3000`
- API Gateway: `http://localhost:4000`

---

## Design and Code Guidelines

1. **Strict UI Accessibility and Contrast**:
   - The user interface must maintain pure stark white (`#ffffff`) background surfaces.
   - Strictly 100/100 WCAG AA contrast compliance across all text and UI elements.
   - Zero emojis anywhere in the interface or production logs.
   - Pure functional accents (Emerald green for verified, Crimson red for conflicts, Dark slate for text).

2. **Cryptographic Integrity**:
   - All changes affecting observation models or audit logging must update and preserve the SHA-256 deterministic hash calculations in `@votewatch/shared`.
   - Never bypass PostgreSQL immutability triggers.

3. **Testing**:
   - All shared logic must have unit tests with Vitest:
     ```bash
     npm run test --workspace=@votewatch/shared
     ```
   - All API endpoints must pass Vitest tests:
     ```bash
     npm run test --workspace=@votewatch/api
     ```
   - Before submitting a pull request, run the end-to-end integration test:
     ```bash
     npx tsx scripts/test-e2e.ts
     ```

---

## Pull Request Guidelines

1. Create a feature branch: `git checkout -b feat/your-feature-name`
2. Follow Conventional Commits:
   - `feat:` new feature
   - `fix:` bug fix
   - `test:` adding or updating tests
   - `docs:` documentation updates
   - `refactor:` code refactoring
3. Ensure all tests pass and code builds cleanly (`npm run build`).
4. Submit your pull request with a clear description of the problem and proposed solution.
