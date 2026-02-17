# Encryption Guide

## Overview

CozyStudy uses:
- `TOKEN_ENCRYPTION_KEY_BASE64` for third-party token encryption (Spotify, etc.)
- `DATA_ENCRYPTION_KEY_BASE64` for field-level user data encryption

Both keys must be base64-encoded 32-byte secrets.

## Generating Keys

```bash
python - <<'PY'
import base64, os
print(base64.b64encode(os.urandom(32)).decode())
PY
```

## Field-Level Encryption

Encrypted fields use AES-256-GCM with:
- random 12-byte nonce
- per-field AAD (`context:user_id`)
- payload version byte for future key rotation

Stored payload format:
`base64(version + nonce + ciphertext_and_tag)`

## Backfill Existing Data

After schema migration:

```bash
python -m scripts.migrate_to_encrypted --batch-size 200
```

## Rollout Strategy

1. Deploy code with dual-write support.
2. Apply migration.
3. Run backfill script.
4. Verify read paths and observability.
5. Remove plaintext dependencies once stable.

