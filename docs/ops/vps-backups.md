# VPS Database Backups

Production at `app.nayeemahmad.com` runs Postgres in the `db` Docker container (`docker-compose.prod.yml`).

## Automated daily backups

```bash
cd /opt/erp71
chmod +x scripts/vps-backup.sh
install -m 0755 scripts/vps-backup.sh /usr/local/bin/erp71-backup
(crontab -l 2>/dev/null; echo '30 2 * * * /usr/local/bin/erp71-backup >> /var/log/erp71-backup.log 2>&1') | crontab -
```

Backups are written to `/var/backups/erp71/` and pruned after 30 days.

The same job also dumps the Sign71 neighbor database (`sign71`) to
`sign71-YYYY-MM-DD_HH-MM-SS.dump` and tars Docker volume `sign71_data` to
`sign71-data-YYYY-MM-DD_HH-MM-SS.tgz`. If the database or volume is missing
(Sign71 not deployed yet), the script warns and still keeps the ERP71 dump.

Crontab runs `/usr/local/bin/erp71-backup`, not the git checkout. After this
script changes, re-install it or the Sign71 dump never runs:

```bash
install -m 0755 /opt/erp71/scripts/vps-backup.sh /usr/local/bin/erp71-backup
```

## Manual backup

```bash
cd /opt/erp71
./scripts/vps-backup.sh
```

## Restore

```bash
BACKUP=/var/backups/erp71/erp71-2026-06-12_02-30-00.dump
cd /opt/erp71
source .env.production
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T db \
  pg_restore --clean --if-exists --no-owner --no-acl \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB" < "$BACKUP"
```

> Stop the backend before restoring if you need a consistent snapshot.

Then bring the restored database up to the running code — schema, platform
catalog and `sync:*` back-fills — and restart the backend. A restart alone is
not enough: the backend skips this at start when its "prepared" marker says
this commit already did it, and the marker cannot tell the database was
replaced (`docs/ops/deployment-runbook.md`, "Database prepare and the marker
volume"):

```bash
docker compose -p erp71 --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps -T backend \
  sh apps/backend/scripts/db-prepare.sh
docker compose -p erp71 --env-file .env.production -f docker-compose.prod.yml restart backend
```

## Restore Sign71

Sign71 is a separate database and volume. Restore its dump into `sign71`, never
into `retail_saas`. `/opt/sign71/.env.production` — especially `SECRET_KEY_BASE`
— must be the same value as when the backup was taken, or DocuSeal cannot
decrypt config and sessions.

```bash
BACKUP=/var/backups/erp71/sign71-YYYY-MM-DD_HH-MM-SS.dump
DATA=/var/backups/erp71/sign71-data-YYYY-MM-DD_HH-MM-SS.tgz
cd /opt/erp71
source .env.production
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T db \
  pg_restore --clean --if-exists --no-owner --no-acl -U "$POSTGRES_USER" -d sign71 < "$BACKUP"

docker run --rm -v sign71_data:/data -v /var/backups/erp71:/backup alpine \
  sh -c "rm -rf /data/*; tar xzf /backup/$(basename "$DATA") -C /data"
```

Then `cd /opt/sign71 && bash scripts/deploy.sh`.

## Legacy (Render / Supabase) backups

> **No longer applies to production.** Production Postgres is now self-hosted in the `db` Docker container on the VPS — use the `pg_dump`-based path above (`scripts/vps-backup.sh`). This section is retained only for any remaining legacy Render/Supabase-hosted databases.

For a legacy Render/Supabase-hosted database, enable PITR in the provider dashboard and use `scripts/backup-db.sh` for on-demand logical dumps:

```bash
DIRECT_URL="postgres://..." ./scripts/backup-db.sh
```