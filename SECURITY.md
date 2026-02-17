# Security Policy

## Reporting a Vulnerability

Please report security issues privately to the maintainers. Do not open public issues for active vulnerabilities.

Include:
- impact and affected components
- reproduction steps
- suggested remediation (if available)

## Security Controls Implemented

- JWT auth (RS256) with HttpOnly cookie support
- CSRF double-submit protection for cookie-auth requests
- Field-level encryption support for sensitive user content
- Password hashing with bcrypt
- Refresh token hashing with SHA-256
- Endpoint-level rate limiting with Redis support and in-memory fallback
- Input sanitization for markdown/HTML content
- Security response headers and optional HTTPS redirect
- GDPR endpoints for export, deletion/anonymization, and consent tracking

## Operational Notes

- Set strong values for `TOKEN_ENCRYPTION_KEY_BASE64` and `DATA_ENCRYPTION_KEY_BASE64`
- Use `COOKIE_SECURE=true` in production
- Restrict `FRONTEND_ORIGINS` to trusted domains only
- Rotate encryption keys through migration procedures and controlled rollouts

