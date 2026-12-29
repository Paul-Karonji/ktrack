# Security policy

KTrack is an election-observation tool, so please report security problems
privately and give us a chance to fix them before they are public.

## Reporting a vulnerability

- Use GitHub's **private vulnerability reporting**: open the repository's
  **Security** tab and choose **Report a vulnerability**. That creates a private
  advisory visible only to the maintainers.
- Do **not** open a public issue, pull request or discussion for an unfixed
  vulnerability.
- Do not include real observer data, live credentials, real polling-station
  forms or personal data. Use synthetic examples.

Please include the affected route or component and commit, steps to reproduce or
a proof of concept, the impact you expect, and any suggested fix.

## What to expect

- We aim to acknowledge reports within a few days.
- We will agree a fix and disclosure timeline with you and credit you in the
  advisory unless you prefer otherwise.
- Please do not publish details before a fix or mitigation is available.

## Scope

In scope: this repository's code (`apps/api`, `apps/web`, `packages/shared`),
authentication and sessions, report counting and audit rules, photo handling,
and the deployment files in `deploy/`.

Out of scope: third-party services (database, object storage, hosting, DNS),
social engineering, denial of service against a live site, and issues that only
affect unsupported versions.

## Known design limits

Read **Known limits** in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#known-limits).
In particular, hashes and triggers make tampering **detectable**, not
impossible: someone who controls the database owner account can disable the
triggers and rebuild the hashes. Keep a copy of the audit chain head elsewhere.
