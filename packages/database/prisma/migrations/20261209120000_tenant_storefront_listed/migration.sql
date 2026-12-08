-- Opt-in to the customer-app Discover directory. Independent of storefront_enabled.
-- Production applies schema via `prisma db push`; this file is the history.
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "storefront_listed" BOOLEAN NOT NULL DEFAULT false;
