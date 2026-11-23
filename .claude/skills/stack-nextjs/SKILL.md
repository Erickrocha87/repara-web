---
name: stack-nextjs
description: Next.js, React, and TypeScript engineering pack — App/Pages Router architecture, server/client boundaries, data fetching and caching, security, accessibility, testing, and quality commands. Use when working on a Next.js app.
paths: ["**/next.config.*", "**/*.tsx", "**/*.jsx", "**/app/**/*.ts", "**/src/**/*.ts"]
user-invocable: false
---

# Stack pack: Next.js + React + TypeScript

## First, check versions and setup
- `package.json`: versions of `next`, `react`, `typescript`. Lockfile decides the package manager (`pnpm-lock.yaml` pnpm, `yarn.lock` yarn, `bun.lock`/`bun.lockb` bun, `package-lock.json` npm). Use only that one.
- Router: `app/` (App Router) or `pages/` (Pages Router); they can coexist, follow each one's rules.
- If the project is on **Next.js 16+**:
  - `cookies()`, `headers()`, `params`, and `searchParams` are async-only.
  - `middleware.ts` is deprecated in favor of `proxy.ts` (exports `proxy`, Node.js runtime).
  - `next lint` was removed; lint with the ESLint CLI.
  - Turbopack is the default bundler; `revalidateTag` takes a cache-profile second argument.
- On older versions, follow that version's docs. Never upgrade by accident.
- **Version-matched docs first:** if `node_modules/next/dist/docs/` exists (recent Next versions ship it and generate an `AGENTS.md` pointing to it), read the relevant pages there before writing Next code. They beat memory and web results.
- With `cacheComponents: true` in `next.config.*`, rendering and caching rules change. Follow the project's existing pattern (`"use cache"`, `connection()`, Suspense boundaries) for request-time data.
- Reuse the UI system already in place (Tailwind, CSS Modules, a component library or design system) and its tokens.

## Architecture (App Router)
- Server Components by default. Put `"use client"` only on the leaf components that need state, effects, or browser APIs.
- Server-only code (database, secrets, backend calls with credentials) lives in modules guarded by `import "server-only"` and is never imported by client components.
- Thin route files (`page.tsx`, `layout.tsx`, `route.ts`) that delegate to feature modules, following the project's folder conventions.
- Centralized data access (e.g. `lib/api/` or a data-access layer). When a separate backend (e.g. a Java API) needs credentials, call it from the server (Server Components, Route Handlers, Server Actions) and validate responses at the boundary (e.g. zod).
- Route segments provide `loading.tsx`, `error.tsx` (client component), and `not-found.tsx` where relevant.

## Data, caching, and mutations
- Be explicit about caching per request/route. User-specific data must never be cached or shared across users.
- Server Actions and Route Handlers are public HTTP endpoints: validate input with a schema, authenticate and authorize inside each one, return typed results, never stack traces.
- Revalidate after mutations (`revalidatePath`, `revalidateTag`/`updateTag` per version). Avoid client-side request waterfalls.

## Security
- Only `NEXT_PUBLIC_*` variables reach the browser; never put secrets there. Validate env at startup if the project does.
- Check authorization at the data-access/server boundary, not only in `proxy`/`middleware` or the UI.
- Session tokens in `httpOnly`, `Secure`, `SameSite` cookies; never in `localStorage`.
- No `dangerouslySetInnerHTML` with untrusted data. Narrow `images.remotePatterns`. Keep security headers per project policy.
- Never log tokens, cookies, or PII, on the server or the client.

## UI and accessibility
- Semantic HTML first: real `<button>`s, `<Link>`/`<a>` for navigation, a label for every form control, alt text, visible focus, keyboard operability. `aria-*` only to fill gaps.
- Every async UI has loading, empty, error, and success states. Forms show field-level errors and a pending state, and prevent double submit.
- `next/image` with dimensions, `next/font`, no layout shift. Respect reduced motion.

## TypeScript and React quality
- Respect `strict` as configured. No `any`, no `as` on untrusted data, no `!` without an invariant; `@ts-expect-error` only with a reason.
- Rules of hooks, effect cleanup, stable list keys, no derived state copied into `useState`.

## Testing
- Unit/component tests with the project's runner (Vitest or Jest) and React Testing Library: query by role/label, assert behavior.
- Mock HTTP at the network layer (MSW or the project's pattern); never real backends in unit tests.
- Async Server Components and critical flows are better covered by E2E (Playwright/Cypress) when present. Add axe checks if the project uses them.

## Quality gates (quality.conf rows)
Replace `npm run`/`npx` with the project's package manager and use only scripts that exist.
```
web | . | format    | npx prettier --check .
web | . | lint      | npm run lint
web | . | typecheck | npx tsc --noEmit
web | . | test      | npm test
web | . | build     | npm run build
web | . | format-file(*.ts,*.tsx,*.js,*.jsx,*.mjs,*.css,*.scss,*.json,*.md) | npx prettier --write {file}
```
- Prettier rows only if Prettier is configured. With Biome: `npx biome check .` and `npx biome format --write {file}`.
- Vitest in CI mode: `npx vitest run`; Jest: `npm test -- --ci`.
- `tsc --noEmit` can fail on a fresh checkout because route types (`PageProps`, `LayoutProps`, typed routes) are generated under `.next/types`. If the installed Next has `next typegen`, use `npx next typegen && npx tsc --noEmit` as the typecheck row. Otherwise run the build before typecheck.
- If the `lint` script still calls `next lint` on Next 16+, it fails: report it, don't silently rewrite the script.
- `build` is slow; during iteration use `--skip build`.

## Review checklist
- [ ] `"use client"` boundaries minimal; no server-only imports in client code
- [ ] Every Server Action and Route Handler validates input and authorizes
- [ ] No secrets in `NEXT_PUBLIC_*`; no user data cached across users
- [ ] Loading/error/empty states; accessible forms and controls
- [ ] Tests for new behavior and its error states
