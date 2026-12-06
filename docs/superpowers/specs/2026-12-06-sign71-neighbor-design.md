# Sign71 neighbor — self-hosted DocuSeal on the shared VPS

**Date:** 2026-12-06
**Status:** Approved in conversation 2026-12-06 (approach: neighbor DocuSeal); this document awaits spec review
**Asked as:** a digital signature tool so ERP71 users can sign any file and send it out for others to sign, preferring a self-hosted open-source neighbor over a module inside Nest.

---

## Problem

ERP71 prints blank “Authorised Signature” lines on invoices, quotations, purchase receipts, and delivery challans. Those are ink-on-paper placeholders. There is no captured signature, no send-to-others flow, and no signed PDF with an audit trail.

Shops also need to sign files that are not ERP documents: a scanned contract, a Word NDA, a supplier PDF, a photo of a form. Building that inside Nest would mean a form builder, multi-signer envelopes, public token pages, and mail. DocuSeal already does that.

---

## Goals

1. A neighbor app **Sign71** at `https://sign.erp71.com` where an allowlisted person can upload a PDF, Office file, or image, place signature/initials/date/name fields, sign it themselves, and send it to anyone (email and/or a copied link). Recipients sign in the browser with no ERP71 account.
2. Signed PDFs and DocuSeal’s audit trail live on the VPS, not a third-party SaaS.
3. Deploy follows `docs/ops/shared-vps-second-app.md`: own directory, own compose project, own Postgres database and role, join `erp71_default`, no bind on 80/443.
4. ERP71 grows a Tools → Sign link that opens Sign71 in a new tab, the same way Tools → Meet71 opens `https://meet.erp71.com/`.
5. Open registration is off after the first admin. Access is the DocuSeal user list (hand-invited). That is the v1 allowlist.

---

## Non-goals (v1)

- Embedding DocuSeal inside `app.erp71.com` (iframe or JS widget).
- Calling DocuSeal’s REST API or webhooks from Nest. Community DocuSeal gates API/embed/SSO/SMS/teams behind **Pro**.
- Per-tenant isolation. Community DocuSeal is one organisation. Every invited user shares one document pool. Do not give every ERP71 shop a login.
- Meet71-style SSO (`/sign71/sso`, one-time codes, `X-Sign71-Service-Key`). Second login is accepted for v1.
- SMS to signers (Pro). v1 is email plus copy-link.
- CCA-licensed Bangladesh digital signature certificates.
- “Send for signature” on quotations, challans, HR letters, or meeting minutes.
- A new `StorePermission`, Prisma models, or Cloudinary folder for signed files.
- Forking or modifying DocuSeal source (AGPL). The neighbor runs the official image unmodified.
- Putting `sign.erp71.com` in git `Caddyfile` (that file is ERP71 + Meet71). Sign71 is a second app; its site block lives in `/opt/erp71/Caddyfile.neighbors`.

Those stay later work.

---

## Who it is for

Platform operator (first DocuSeal admin) plus the people they invite by email in DocuSeal Settings → Users. Typical invitees: shop owners who already use Meet71, KH Trading principals, platform staff.

A cashier who can see Tools does not automatically get a Sign71 account. The ERP71 nav link is visible without a new permission (same as `tools.meet71`); DocuSeal login is the gate. Someone without an account hits Sign71’s sign-in page.

External signers never log in. They open the submission URL from the email or the copied link.

---

## Placement

| Surface | Detail |
|---|---|
| Product | `https://sign.erp71.com` — DocuSeal’s own UI |
| ERP71 entry | Tools → Sign, nav id `tools.sign71`, absolute `href` `https://sign.erp71.com/`. Sidebar already treats `https://` hrefs as external (Meet71). |
| Recipients | DocuSeal email and/or copied submitter URL |
| Admin of Sign71 | First-boot DocuSeal admin, then invited users. No ERP71 `/admin/sign71` console in v1. |

No new in-app page. No `/tools/sign` route.

---

## Architecture

Two repos, one VPS, shared Postgres server, shared Caddy.

```
Browser ──► erp71-caddy-1
              │
              ├─ app.erp71.com / api.erp71.com / meet.erp71.com   (git Caddyfile)
              └─ sign.erp71.com  ──►  sign71-app-1:3000          (Caddyfile.neighbors)

sign71-app-1
  image: docuseal/docuseal:<pinned tag>
  DATABASE_URL ──► erp71-db-1 / database sign71 / role sign71
  files        ──► docker volume sign71_data  (DocuSeal /data)
  SMTP         ──► dedicated from-address (see Key decisions)
```

Sign71 does not call Nest. Nest does not call Sign71. The only ERP71 coupling is a nav href and ops docs.

Public submitter URLs (`/s/…` or whatever the pinned DocuSeal version uses) must stay unauthenticated. Do not put `basic_auth` on `sign.erp71.com`.

---

## Key decisions

1. **Engine is official DocuSeal OSS, unmodified.** Best builder for “any file + send out.” One container. AGPL is satisfied by running the image, not forking it into the commercial SaaS. Do not copy DocuSeal code into `apps/backend`.

2. **Neighbor, not first-party Caddy.** Hostname is first-party (`sign.erp71.com`) but the site block is **not** added to git `Caddyfile`. Meet71 is the exception because its block is already in git. Sign71 follows JobXprss / Scrum71: `/opt/sign71` + `Caddyfile.neighbors` edited in place (`cat >` / `tee`, never `mv`). Reload with `sync_caddy_config` from `scripts/caddy-edge.sh`.

3. **Compose project `sign71`, service `app`, container `sign71-app-1`.** Caddy reverse_proxy uses the **container name**. Join external network `erp71_default`. `expose: 3000` only. Pin the image tag (or digest) in compose; do not ship `latest`.

4. **Dedicated Postgres database `sign71` and role `sign71` on `erp71-db-1`.** Never the `erp71` database. Password URL-encoded in `DATABASE_URL`. DocuSeal can run SQLite; this VPS already dumps Postgres, so Postgres is required.

5. **Files on a named Docker volume**, not the VPS working tree and not Cloudinary. Signed PDFs grow; the volume is part of backup. S3 is a later swap via DocuSeal’s documented storage env, not v1.

6. **Own SMTP, dedicated From.** Signing invites must not silently reuse ERP71’s tenant-billed mail identity. Use a From such as `sign@erp71.com` (or the existing platform transactional From if DNS/SPF already allows it). Provider and credentials are ops, recorded in `/opt/sign71/.env.production` (chmod 600). Until SMTP works, copy-link still sends documents; email is required before inviting non-operators as signers.

7. **Closed signup after first admin.** First HTTP visit to `sign.erp71.com` creates the platform admin (Nayeem). Then disable public registration (DocuSeal setting and/or `SIGNUP_ENABLED=false` if the pinned image has it). Invite-only from then on.

8. **One shared org is a product constraint, not an accident.** Document it on the Tools → Sign label/subtitle and in the runbook: this is a platform signing desk, not a per-shop vault. Do not onboard a tenant whose contracts must be invisible to other invitees.

9. **ERP71 nav copies Meet71.** New leaf `tools.sign71` under Tools, after `tools.meet71` (order 3, shift meetings and later leaves down — or append after `tools.note-counter`; **append** is safer for saved layouts). Absolute href, no `NAV_PERMISSIONS` tag, nine locales, `sync-nav-layout --nodes=tools.sign71`. No voice-nav target unless Meet71 already has one (it does not).

10. **No Sign71 → ERP71 internal API in v1.** That keeps `/api/v1/internal/*` 404 behaviour unchanged and avoids a second service secret.

---

## Sign71 repo

New GitHub repo `nayeem-ahmad/sign71` (private is fine; the running image is the AGPL program). It is **not** a DocuSeal fork. Contents:

| Path | Role |
|---|---|
| `docker-compose.prod.yml` | `app` from pinned `docuseal/docuseal`, `env_file: .env.production`, volume `sign71_data:/data`, network `erp71_default` external, `restart: unless-stopped`, `expose: ["3000"]` |
| `.env.production.example` | `DATABASE_URL`, `HOST=https://sign.erp71.com`, secret, SMTP, signup flag. No real secrets. |
| `scripts/deploy.sh` | Fetch, compose up `--build` if a local Dockerfile exists otherwise `pull` + `up -d`, health-check `https://sign.erp71.com`. Does **not** edit Caddy (neighbors are hand-edited once). |
| `README.md` | First-boot admin, disable signup, invite users, SMTP, backup of DB + volume |
| `.github/workflows/deploy.yml` | Optional; v1 may be SSH + `deploy.sh` only, same as early Meet71 |

Local dev: `docker run` with SQLite is enough for a spike; production is Postgres.

DocuSeal env var names follow the pinned image’s docs at implement time (`HOST`, `DATABASE_URL`, `SECRET_KEY_BASE`, SMTP_* / FROM). Do not invent names in ERP71 code.

---

## VPS work (once)

Follow `docs/ops/shared-vps-second-app.md` plus:

1. DNS `A` `sign.erp71.com` → `66.116.236.127`.
2. `CREATE ROLE sign71 …; CREATE DATABASE sign71 OWNER sign71;`
3. Clone to `/opt/sign71`, `.env.production` chmod 600.
4. `docker compose -p sign71 --env-file .env.production -f docker-compose.prod.yml up -d`
5. Neighbors site block, in place:

```caddy
sign.erp71.com {
    encode zstd gzip
    reverse_proxy sign71-app-1:3000
}
```

6. `sync_caddy_config`.
7. First visit: create admin, disable signup, send one test envelope to a personal inbox, confirm the signed PDF downloads.

If compose project `sign71` uses its own default network as well as `erp71_default`, add that net name to `/opt/erp71/caddy-extra-networks` only if Caddy is not already on `erp71_default` with the container. Prefer attaching **only** `erp71_default` so Caddy needs no extra net.

Disk on this host is tight. The DocuSeal volume will grow with PDFs. After first deploy, record `docker system df` and include the volume in `scripts/vps-backup.sh` / the existing backup doc — exact hook left to the builder.

RAM: budget ~1 GB for `sign71-app-1`. Do not set a memory limit that OOMs a PDF render.

---

## ERP71 code (this monorepo)

Small, additive, no schema.

| File | Change |
|---|---|
| `packages/shared-types/navigation.ts` | `tools.sign71` node, default layout leaf, comment for `sync-nav-layout` |
| `packages/shared-types` nav tests if they snapshot Tools children | include `tools.sign71` |
| `apps/frontend/src/lib/localization/messages/*/core.ts` (all nine) | `sidebar.items.sign71` (English: `Sign`) |
| `apps/frontend/src/components/Sidebar.test.tsx` | href `https://sign.erp71.com/` (mirror the Meet71 assertion) |
| `docs/ops/deployment-runbook.md` | section “Other apps on this host: Sign71” |
| `TODO.md` | ROADMAP item; COMPLETED line when the nav ships |

Boot: `npx tsx packages/database/prisma/sync-nav-layout.ts --nodes=tools.sign71` (dry-run first), same note as Meet71. Host `npx` is missing on the VPS; run inside `erp71-backend-1`.

Optional subtitle on the Tools link is unnecessary; Meet71 has none.

---

## Files (ERP71)

Touched only for the nav + docs. Sign71 compose and secrets never land in this repo.

---

## Testing

**ERP71**

- Nav catalog / Sidebar tests: Tools contains `tools.sign71` with the absolute href; it is skipped as an in-app route (same as Meet71 in `recent-nav`).
- Locale files compile; missing key would fail the existing i18n tests if they assert every `labelKey`.
- No backend tests. No Prisma.

**Sign71 / ops (manual on the VPS after DNS+TLS)**

- `curl -I https://sign.erp71.com` → 200 (or 302 to setup/login).
- Create admin, disable signup, invite a second user, upload a one-page PDF, place a signature field, send to a second inbox, sign on a phone, download the sealed PDF.
- Confirm a stranger cannot register.
- Confirm `https://app.erp71.com/api/v1/internal/*` is still 404 (unchanged).

No Playwright against DocuSeal in the ERP71 workflow.

---

## Rollout

1. Spec review (this document).
2. Create `nayeem-ahmad/sign71`, compose, example env, deploy script.
3. VPS: DNS, database, container, neighbors block, SMTP, first admin.
4. ERP71 PR: nav leaf + locales + Sidebar test + runbook. Feature branch → `dev` PR, then `dev` → `main` when asked.
5. `sync-nav-layout --nodes=tools.sign71` after the production deploy.

Sign71 can go live before the ERP71 nav ships; the URL works on its own. The nav is the discoverability piece.

Rollback: remove the neighbors block (in place), `sync_caddy_config`, `docker compose -p sign71 down`. Keep the volume and database until soak. Do not `docker rm -v`. DNS can stay.

---

## Later (explicitly out of v1)

- Meet71-shaped SSO and an ERP71 allowlist/deny table.
- DocuSeal Pro if we need tenants, API, embed, or SMS identity.
- “Send for signature” on quotations / challans / HR, via API, once Pro or an in-house envelope exists.
- Move `sign.erp71.com` into git `Caddyfile` if Sign71 becomes as first-party as Meet71.
- CCA certificates / PAdES with a licensed Bangladeshi CA.

---

## Left to the builder

- Exact DocuSeal image tag/digest and env var names from that version’s docs.
- SMTP provider and the exact From address (must pass SPF/DKIM for `erp71.com`).
- Whether deploy is GitHub Actions or SSH-only for v1.
- Backup hook for `sign71` database + `sign71_data` volume.
- Layout order of `tools.sign71` among Tools children (append at the end of Tools is the default; do not renumber Meet71/Meetings).
- Whether `HOST` needs a trailing slash; follow DocuSeal.
