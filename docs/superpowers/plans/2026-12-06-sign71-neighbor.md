# Sign71 Neighbor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run DocuSeal as Sign71 at `https://sign.erp71.com` on the shared VPS, and add Tools → Sign in ERP71 that opens that URL in a new tab.

**Architecture:** New GitHub repo `nayeem-ahmad/sign71` is a compose wrapper around the official `docuseal/docuseal` image (unmodified). It joins `erp71_default`, uses a dedicated Postgres database on `erp71-db-1`, and is published by a `Caddyfile.neighbors` site block. ERP71 does not call Sign71; the only coupling is an absolute nav href, same as `tools.meet71`.

**Tech Stack:** Docker Compose, DocuSeal OSS, Postgres on `erp71-db-1`, Caddy (`erp71-caddy-1`), Next.js nav in the ERP71 monorepo.

**Spec:** `docs/superpowers/specs/2026-12-06-sign71-neighbor-design.md`

## Global Constraints

- Official `docuseal/docuseal` image only. Do not fork, vendor, or copy DocuSeal source into ERP71. Pin a version tag or digest; never `latest`.
- Compose project `sign71`, service `app`, container `sign71-app-1`. `expose: ["3000"]` only. No bind on 80/443. No Caddy or Postgres service in Sign71 compose.
- Database `sign71`, role `sign71`, host `erp71-db-1`. Never `DATABASE_URL` to database `erp71`.
- Files on named volume `sign71_data` mounted at `/data` (DocuSeal’s docker-run path).
- `sign.erp71.com` lives in `/opt/erp71/Caddyfile.neighbors`, edited in place (`cat >` / `tee`, never `mv`). Reload with `sync_caddy_config`. Do not add the host to git `Caddyfile`.
- No `basic_auth` on `sign.erp71.com` (submitter URLs must stay public).
- No Nest module, Prisma model, SSO, API, embed, or SMS in v1.
- Nav id `tools.sign71`, href `https://sign.erp71.com/`, icon `FilePen`, labelKey `sidebar.items.sign71`. No `NAV_PERMISSIONS` tag. Append as Tools sortOrder `13`; do not renumber Meet71 or Meetings.
- Nine locales (`en bn ms hi de fr es ur ar`). `bn` is real Bangla. `catalog.test.ts` enforces structure.
- ERP71 work: branch from `origin/dev` in `.claude/worktrees/`. Author Nayeem Ahmad `<nayeem.ahmad@gmail.com>`. After `packages/shared-types` edits: `npm run build --workspace packages/shared-types`.
- Sign71 work: new repo, not this monorepo. VPS: `root@66.116.236.127`.
- Update `TODO.md` in the same commit as the ERP71 feature code (one COMPLETED line at ship).

## File map

| File | Role |
|---|---|
| `nayeem-ahmad/sign71` `docker-compose.prod.yml` | DocuSeal app on `erp71_default` |
| `nayeem-ahmad/sign71` `.env.production.example` | `DATABASE_URL`, `HOST`, `SECRET_KEY_BASE`, SMTP, `FORCE_SSL` |
| `nayeem-ahmad/sign71` `scripts/deploy.sh` | pull + up; does not touch Caddy |
| `nayeem-ahmad/sign71` `README.md` | first-boot admin, disable signup, invite, SMTP |
| `/opt/erp71/Caddyfile.neighbors` | `sign.erp71.com` → `sign71-app-1:3000` (VPS only) |
| `packages/shared-types/navigation.ts` | `tools.sign71` registry + default layout |
| `apps/frontend/src/lib/nav-icons.ts` | `FilePen` |
| `apps/frontend/src/lib/localization/messages/*/core.ts` | `sidebar.items.sign71` |
| `apps/backend/scripts/db-prepare.sh` | `sync:nav-sign71` |
| `scripts/vps-backup.sh` | dump `sign71` + tar `sign71_data` |
| `docs/ops/deployment-runbook.md` | “Other apps on this host: Sign71” |

## Review Focus

1. **Wrong database.** A `DATABASE_URL` whose path is `/erp71` writes DocuSeal tables into the production ERP. Task 1 compose example uses `/sign71`; Task 3 SQL creates that database before `up`.
2. **Caddy stale inode.** `mv` / `sed -i` on `Caddyfile.neighbors` leaves the container reading the old file. Task 3 writes in place and calls `sync_caddy_config`.
3. **Open registration.** First visitor becomes admin; if signup stays on, anyone can join the one shared org. Task 3 disables it before inviting anyone.
4. **`basic_auth` on the host.** Recipients with a submitter link get 401. Task 3 curl of a public path is 200/302, not 401.
5. **`SECRET_KEY_BASE` rotated.** Encrypted DocuSeal config and sessions die. Example env says generate once with `openssl rand -hex 64` and never change it.

---

### Task 1: Sign71 compose wrapper

**Files:**
- Create (new repo `nayeem-ahmad/sign71`): `docker-compose.prod.yml`, `.env.production.example`, `.gitignore` (must ignore `.env.production`)

**Interfaces:**
- Produces: compose project `sign71`, service `app` → container `sign71-app-1`, port 3000 internal, volume `sign71_data`, external network `erp71_default`.
- Env keys (DocuSeal docs): `DATABASE_URL`, `SECRET_KEY_BASE`, `HOST=sign.erp71.com`, `FORCE_SSL=true`, optional `SMTP_ADDRESS` / `SMTP_PORT` / `SMTP_USERNAME` / `SMTP_PASSWORD` / `SMTP_AUTHENTICATION` / `SMTP_FROM`.

- [ ] **Step 1: Create the GitHub repo `nayeem-ahmad/sign71`** (private is fine). Clone it next to erp71, not inside it.

- [ ] **Step 2: Write `docker-compose.prod.yml`**

Pin `image: docuseal/docuseal:<version>` by pulling once and recording the tag on Docker Hub (not `latest`). Shape:

```yaml
services:
  app:
    image: docuseal/docuseal:<pinned>
    env_file: [.env.production]
    restart: unless-stopped
    expose: ["3000"]
    volumes:
      - sign71_data:/data
    networks: [shared_vps]
volumes:
  sign71_data:
networks:
  shared_vps:
    external: true
    name: erp71_default
```

No `ports:`, no `postgres` service, no `caddy` service.

- [ ] **Step 3: Write `.env.production.example`**

```
DATABASE_URL=postgresql://sign71:CHANGE_ME@erp71-db-1:5432/sign71
SECRET_KEY_BASE=  # openssl rand -hex 64 — generate once, never rotate
HOST=sign.erp71.com
FORCE_SSL=true
# SMTP_* and SMTP_FROM=sign@erp71.com when mail is ready
```

Comment that a special character in the DB password must be URL-encoded.

- [ ] **Step 4: Validate compose**

Run: `docker compose -f docker-compose.prod.yml config`
Expected: exits 0; printed YAML has no `80:80`/`443:443`; image is not `:latest`; network name is `erp71_default`.

- [ ] **Step 5: Commit on `main` of sign71**

```bash
git add docker-compose.prod.yml .env.production.example .gitignore
git commit -m "chore: production compose for DocuSeal on the ERP71 VPS"
```

---

### Task 2: Sign71 deploy script and README

**Files:**
- Create: `nayeem-ahmad/sign71` `scripts/deploy.sh`, `README.md`

**Interfaces:**
- Consumes: Task 1 compose + env file at `/opt/sign71/.env.production`
- Produces: `scripts/deploy.sh` that `cd`s to the repo, `git pull --ff-only` when it is a git checkout, then `docker compose -p sign71 --env-file .env.production -f docker-compose.prod.yml pull && up -d`. It does **not** edit Caddy.

- [ ] **Step 1: Write `scripts/deploy.sh`**

`set -euo pipefail`. After `up -d`, wait until `docker compose -p sign71 … exec -T app wget -q -O /dev/null http://127.0.0.1:3000/` (or `curl` if the image has it) succeeds, or print logs and exit 1. Public `https://sign.erp71.com` may 502 until Task 3 Caddy exists; do not fail the script on the public URL.

- [ ] **Step 2: `chmod +x scripts/deploy.sh`**

- [ ] **Step 3: Write `README.md`**

Must include, in this order: clone to `/opt/sign71`; create DB/role (SQL from Task 3); copy `.env.production.example` → `.env.production` chmod 600; generate `SECRET_KEY_BASE`; first HTTP visit creates the admin; **then disable public registration** in DocuSeal settings; invite users; SMTP; “one shared org — do not onboard a shop whose contracts must be invisible to other invitees”; Caddy is ERP71’s neighbors file, not this script.

- [ ] **Step 4: Commit**

```bash
git add scripts/deploy.sh README.md
git commit -m "chore: deploy script and first-boot notes"
```

---

### Task 3: VPS bring-up

**Files:**
- Modify (VPS only): Postgres on `erp71-db-1`; `/opt/sign71`; `/opt/erp71/Caddyfile.neighbors`; DNS `A` `sign` → `66.116.236.127`

**Interfaces:**
- Consumes: Task 1–2 repo on GitHub
- Produces: live `https://sign.erp71.com` with signup closed

This task is SSH to production. Do not run it from a laptop compose that publishes 3000.

- [ ] **Step 1: DNS**

`sign.erp71.com` A record → `66.116.236.127`. Wait until `dig +short sign.erp71.com` returns that IP.

- [ ] **Step 2: Database**

```bash
docker exec -it erp71-db-1 psql -U postgres -d postgres
```

```sql
CREATE ROLE sign71 WITH LOGIN PASSWORD '<generated>';
CREATE DATABASE sign71 OWNER sign71;
GRANT ALL PRIVILEGES ON DATABASE sign71 TO sign71;
```

Confirm `\l` lists `sign71` and does not change owner of `erp71`.

- [ ] **Step 3: App**

Clone to `/opt/sign71`. Write `.env.production` (chmod 600) with the real URL-encoded password and a once-generated `SECRET_KEY_BASE`. `bash scripts/deploy.sh`. `docker ps` shows `sign71-app-1` on `erp71_default`.

- [ ] **Step 4: Caddy**

Append in place to `/opt/erp71/Caddyfile.neighbors` (the file is a bind mount; never `mv` a tempfile over it):

```caddy
sign.erp71.com {
    encode zstd gzip
    reverse_proxy sign71-app-1:3000
}
```

Then:

```bash
cd /opt/erp71
COMPOSE_PROJECT=erp71 REPO_ROOT=/opt/erp71 bash -c '
  compose() { docker compose -p erp71 --env-file .env.production -f docker-compose.prod.yml "$@"; }
  source scripts/caddy-edge.sh
  sync_caddy_config
'
```

- [ ] **Step 5: Smoke**

```bash
curl -sI https://sign.erp71.com | head -n 1
curl -s -o /dev/null -w '%{http_code}\n' https://app.erp71.com/api/v1/internal/meet71/membership
```

Expected: Sign71 is `200` or `302` (setup/login), **not** `401`. Internal Meet71 path still `404`.

- [ ] **Step 6: First admin**

Open `https://sign.erp71.com` as Nayeem. Create the admin. Disable public registration. Do not invite a second user until SMTP or copy-link is confirmed.

- [ ] **Step 7: One envelope**

Upload a one-page PDF, place a signature field, copy the submitter link, sign it in a private window, download the PDF. If SMTP is configured, send to a personal inbox as well.

SMTP: use Resend (already on this host) with `SMTP_FROM` `sign@erp71.com` if SPF/DKIM allows it; otherwise the existing platform transactional From. Copy-link is enough to finish this task if DNS for `sign@` is not ready.

---

### Task 4: ERP71 Tools → Sign

**Files:**
- Modify: `packages/shared-types/navigation.ts` (`NAV_REGISTRY` next to `tools.meet71`; `DEFAULT_TENANT_NAV_LAYOUT` after `tools.note-counter`; comment for `sync-nav-layout --nodes=tools.sign71`)
- Modify: `apps/frontend/src/lib/nav-icons.ts` (import + `NAV_ICON_MAP.FilePen`)
- Modify: `apps/frontend/src/lib/nav-icons.test.ts`
- Modify: `apps/frontend/src/components/Sidebar.test.tsx` (lucide mock `FilePen`; new describe)
- Modify: `apps/frontend/src/lib/localization/messages/{en,bn,ms,hi,de,fr,es,ur,ar}/core.ts` (`sidebar.items.sign71` next to `meet71`)
- Modify: `apps/backend/scripts/db-prepare.sh` (new `sync:nav-sign71` step after `sync:nav-tools-2026-11b`)

**Interfaces:**
- Consumes: live `https://sign.erp71.com/` (href works even if Task 3 is still DNS-pending; do not block this PR on TLS)
- Produces: `NAV_REGISTRY['tools.sign71']` = `{ id: 'tools.sign71', kind: 'link', icon: 'FilePen', labelKey: 'sidebar.items.sign71', href: 'https://sign.erp71.com/' }`

- [ ] **Step 1: Write the failing Sidebar test**

In `apps/frontend/src/components/Sidebar.test.tsx`, add `FilePen: icon` to the lucide mock. Add:

```ts
describe('Sidebar — Sign71 under Tools', () => {
    it('opens the separate Sign71 app from Tools in a new tab', () => {
        render(<Sidebar canAccessAccounting />);
        fireEvent.click(screen.getByText('Tools'));
        const sign71 = screen.getByRole('link', { name: 'Sign' });
        expect(sign71).toHaveAttribute('href', 'https://sign.erp71.com/');
        expect(sign71).toHaveAttribute('target', '_blank');
        expect(sign71).toHaveAttribute('rel', 'noopener noreferrer');
    });
});
```

Run: `cd apps/frontend && npx jest --runTestsByPath src/components/Sidebar.test.tsx -t 'Sign71'`
Expected: FAIL (no Sign link).

- [ ] **Step 2: Extend `nav-icons.test.ts`**

```ts
it('covers every NAV_REGISTRY icon name', () => {
    const missing = [...new Set(Object.values(NAV_REGISTRY).map((e) => e.icon))]
        .filter((name) => !NAV_ICON_MAP[name]);
    expect(missing).toEqual([]);
});
```

Run: `cd apps/frontend && npx jest --runTestsByPath src/lib/nav-icons.test.ts`
Expected: FAIL on `FilePen` once the registry exists, or PASS until then if you add the map first. Add `FilePen` to the map in the same task as the registry.

- [ ] **Step 3: Implement the nav node, icon, locales, db-prepare**

Registry comment: “Sign71 is a separate product on its own origin; the sidebar opens it in a new tab.” Layout: `layoutNode('tools.sign71', 'tools', 13)`. Locales:

| locale | `sidebar.items.sign71` |
|---|---|
| en | Sign |
| bn | স্বাক্ষর |
| ms | Tandatangan |
| hi | हस्ताक्षर |
| de | Signieren |
| fr | Signer |
| es | Firmar |
| ur | دستخط |
| ar | توقيع |

`db-prepare.sh` (same `npm run sync:nav-layout` form as the neighboring steps):

```sh
step sync:nav-sign71 \
    npm run sync:nav-layout --workspace=@erp71/database -- --nodes=tools.sign71
```

- [ ] **Step 4: Run tests**

```bash
npm run build --workspace packages/shared-types
cd apps/frontend && npx jest --runTestsByPath src/components/Sidebar.test.tsx src/lib/nav-icons.test.ts src/lib/nav-label-keys.test.ts src/lib/localization/messages/catalog.test.ts
```

Expected: PASS. `nav-label-keys` fails if a locale missed the key; `catalog.test.ts` fails if structures diverge.

- [ ] **Step 5: Lint the touched frontend files**

Run: `cd apps/frontend && npx next lint --quiet --file src/components/Sidebar.test.tsx --file src/lib/nav-icons.ts --file src/lib/nav-icons.test.ts`
Expected: no new errors.

- [ ] **Step 6: Commit on the ERP71 feature branch**

```bash
git add packages/shared-types/navigation.ts \
  apps/frontend/src/lib/nav-icons.ts apps/frontend/src/lib/nav-icons.test.ts \
  apps/frontend/src/components/Sidebar.test.tsx \
  apps/frontend/src/lib/localization/messages/*/core.ts \
  apps/backend/scripts/db-prepare.sh
git commit -m "feat(nav): Tools → Sign opens sign.erp71.com"
```

Do not stage `package-lock.json` or `.vscode/settings.json`.

---

### Task 5: Runbook, backups, TODO

**Files:**
- Modify: `docs/ops/deployment-runbook.md` (new subsection after Meet71)
- Modify: `docs/ops/vps-backups.md` (sign71 dump + volume tarball)
- Modify: `scripts/vps-backup.sh` (second `pg_dump` of database `sign71`; tar volume `sign71_data`)
- Modify: `TODO.md`

**Interfaces:**
- Consumes: container `sign71-app-1`, database `sign71`, volume `sign71_data`
- Produces: daily ` /var/backups/erp71/sign71-*.dump` and `sign71-data-*.tgz` next to the existing erp71 dumps

- [ ] **Step 1: Backup script**

After the erp71 dump, still as user `postgres` on `erp71-db-1`:

```bash
docker compose -p erp71 --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  pg_dump --format=custom --no-acl --no-owner -U "$POSTGRES_USER" -d sign71 \
  > "${BACKUP_DIR}/sign71-${TIMESTAMP}.dump"
```

If `sign71` does not exist yet, skip with a warning (do not fail the erp71 dump). Tar:

```bash
docker run --rm -v sign71_data:/data:ro -v "$BACKUP_DIR":/backup alpine \
  tar czf "/backup/sign71-data-${TIMESTAMP}.tgz" -C /data .
```

Prune `sign71-*.dump` and `sign71-data-*.tgz` with the same `RETENTION_DAYS`.

- [ ] **Step 2: Runbook subsection “Other apps on this host: Sign71”**

Mirror the Meet71 bullets: joins `erp71_default`; container `sign71-app-1:3000`; **neighbors file, not git Caddyfile**; own DB `sign71`; volume `sign71_data`; deploy `cd /opt/sign71 && bash scripts/deploy.sh`; one shared org; signup must stay closed; `curl -I https://sign.erp71.com`.

- [ ] **Step 3: `TODO.md`**

Keep the ROADMAP Sign71 item until Task 3 is live. Add one COMPLETED line when the ERP71 nav ships: Tools → Sign opens `sign.erp71.com`. Check off the ROADMAP item only after Task 3 smoke is done.

- [ ] **Step 4: Commit**

```bash
git add docs/ops/deployment-runbook.md docs/ops/vps-backups.md scripts/vps-backup.sh TODO.md
git commit -m "docs: Sign71 neighbor runbook and backups"
```

If this is the same ERP71 PR as Task 4, it may be the same commit as the nav — prefer two commits as above.

---

## After the ERP71 PR is on `main`

On the VPS, inside `erp71-backend-1` (host `npx` is missing):

```bash
npm run sync:nav-layout --workspace=@erp71/database -- --nodes=tools.sign71 --dry-run
npm run sync:nav-layout --workspace=@erp71/database -- --nodes=tools.sign71
```

`db-prepare` on the next deploy also runs `sync:nav-sign71`.
