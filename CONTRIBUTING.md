# Contributing to CozyStudy

Thanks for contributing to CozyStudy. This guide helps collaborators work together effectively.

## How to Contribute

- **If you have write access:** Create a branch, make changes, open a Pull Request.
- **If you don't:** Fork the repo, make changes in your fork, open a PR from your fork.

## Branch Naming

- `feature/xxx` – new features
- `fix/xxx` – bug fixes
- `docs/xxx` – documentation only
- `refactor/xxx` – code refactoring

Examples: `feature/pomodoro-sounds`, `fix/login-validation`, `docs/setup-guide`.

## Pull Request Process

1. Create a branch from `main`.
2. Make your changes and commit with clear messages.
3. Push and open a PR against `main`.
4. Link to an issue if applicable (e.g. "Fixes #123").
5. Ensure CI passes (backend tests, frontend build).
6. Request review from a collaborator.
7. Address feedback, then merge when approved.

## PR Template Checklist

When opening a PR, consider:

- [ ] Code follows existing style (Ruff for Python, ESLint for TS).
- [ ] Tests pass (if applicable).
- [ ] Documentation updated if needed.
- [ ] No secrets or credentials committed.

## Code Style

- **Python:** Ruff. Run `ruff check .` and `ruff format .` before committing.
- **TypeScript/React:** ESLint. Run `cd web && npm run lint` before committing.

## Security

- Never commit `secrets/`, `.env`, or `*.pem` files.
- Do not hardcode API keys or passwords.
- Report security issues privately to the maintainers.
