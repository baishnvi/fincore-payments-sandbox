"""Generate a local .env from .env.example with random secrets."""

import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
source = ROOT / ".env.example"
target = ROOT / ".env"

if target.exists():
    raise SystemExit(".env already exists; not overwriting it")

pg_user = "fincore"
pg_password = secrets.token_hex(16)
values = {
    "POSTGRES_USER": pg_user,
    "POSTGRES_PASSWORD": pg_password,
    "REDIS_PASSWORD": secrets.token_hex(16),
    "JWT_SECRET": secrets.token_hex(32),
    "MFA_SECRET": secrets.token_hex(32),
    "PROVIDER_WEBHOOK_SECRET": secrets.token_hex(32),
    "DATABASE_URL": f"postgres://{pg_user}:{pg_password}@127.0.0.1:5433/fincore_dev",
    "TEST_DATABASE_URL": f"postgres://{pg_user}:{pg_password}@127.0.0.1:5433/fincore_test",
}

lines = source.read_text().splitlines()
updated = []
for line in lines:
    if "=" in line:
        key = line.split("=", 1)[0]
        if key in values:
            updated.append(f"{key}={values[key]}")
            continue
    updated.append(line)

target.write_text("\n".join(updated) + "\n")
print("Created .env with generated local secrets.")