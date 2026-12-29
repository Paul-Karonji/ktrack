## What and why

<!-- What changes, and which problem does it solve? Link related issues. -->

## Checklist

- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass locally (`pnpm build` too if runtime code changed)
- [ ] Changes to counting or review rules include an integration test in `apps/api/test/integration`
- [ ] New routes are private unless marked `@Public()`, and public responses never name observers
- [ ] Schema changes are Prisma migrations; new tables enable row level security and, where they are records, immutability triggers
- [ ] No secrets, `.env` files, real observer data, real polling-station photos or personal deployment notes
- [ ] Documentation updated if behaviour, setup or deployment files changed

## Notes for reviewers

<!-- Screenshots for UI changes, migration notes, anything worth checking closely. -->
