-- SHELL07-001: the BetterAuth identity tables on D1.
--
-- This is the byte-exact DDL the official BetterAuth generator
-- (`@better-auth/cli generate`) emits for this task's auth options —
-- emailAndPassword enabled, session.cookieCache { enabled, maxAge 300 },
-- rateLimit { storage: "database", customRules["/sign-in/email"] } — against
-- the SQLite dialect (D1 is SQLite). No column is hand-added or hand-dropped:
-- if lib/auth.ts grows a plugin or an additional field, regenerate rather
-- than edit, and add a NEW migration file (D1 migrations are append-only
-- once applied).
--
-- Applied with, from packages/web:
--   npx wrangler d1 migrations apply DB --local
--   npx wrangler d1 migrations apply DB --remote

create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);

create table "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);

create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);

create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);

create table "rateLimit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);

create index "session_userId_idx" on "session" ("userId");

create index "account_userId_idx" on "account" ("userId");

create index "verification_identifier_idx" on "verification" ("identifier");
