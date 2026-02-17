# GDPR Features

## Implemented Endpoints

- `GET /api/v1/users/me/export`  
  Exports user-owned data as JSON (portability).

- `DELETE /api/v1/users/me?hard=false|true`  
  Soft anonymization (default) or hard deletion.

- `GET /api/v1/users/me/consents`  
  Returns consent history for the authenticated user.

- `POST /api/v1/users/me/consents`  
  Creates/updates consent record for a specific type/version.

## Auditability

Security-relevant operations are stored in `audit_logs`, including:
- data export and deletion actions
- consent changes

## Data Retention Controls

Configuration:
- `DATA_RETENTION_DAYS`
- `AUDIT_LOG_RETENTION_DAYS`

Use scheduled jobs/cron tasks to apply retention windows in production.

