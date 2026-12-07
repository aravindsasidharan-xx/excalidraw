# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Project Structure

Excalidraw is a **monorepo** with a clear separation between the core library and the application:

- **`packages/excalidraw/`** - Main React component library published to npm as `@excalidraw/excalidraw`
- **`excalidraw-app/`** - Full-featured web application (excalidraw.com) that uses the library
- **`packages/`** - Core packages: `@excalidraw/common`, `@excalidraw/element`, `@excalidraw/history`, `@excalidraw/math`, `@excalidraw/utils`
- **`examples/`** - Integration examples (NextJS, browser script)

Work in `packages/*` for editor features, in `excalidraw-app/` for app-only features (collab, share links, Sentry).

## Commands

Requires Node >=22.13 and pnpm (version pinned via `packageManager`). Run from the repo root.

```bash
pnpm start                              # dev server (runs `pnpm install` first, then Vite)
pnpm test:app --watch=false             # all tests, once (plain `pnpm test` / `test:app` is watch mode)
pnpm test:app <path> --watch=false      # one file; add -t "name" to filter by test name
pnpm test:update                        # all tests once, updating snapshots
pnpm test:typecheck                     # tsc
pnpm test:code                          # eslint, zero warnings allowed
pnpm fix                                # prettier --write + eslint --fix
pnpm test:all                           # typecheck + eslint + prettier + tests (CI equivalent)
pnpm build:packages                     # build library packages (ordered; see root package.json)
```

## Before calling a change done

1. `pnpm test:typecheck`
2. `pnpm fix`, then `pnpm test:code` and `pnpm test:other` (prettier check) must be clean
3. `pnpm test:update` and review any snapshot diffs: only expected ones should change
4. For UI changes, run `pnpm start` and exercise the feature in the browser; passing tests alone don't prove it works

## Architecture and gotchas

- Internal packages resolve to their **sources** through the `excalidraw-source` export condition (tsconfig, Vite, Vitest, esbuild scripts), so no build is needed for dev/tests. `publishConfig.exports` holds the dist exports.
- A package can't import itself by name: use relative imports inside a package.
- `packages/excalidraw/components/App.tsx` is the central class component (`AppState`), extended by many `App.*.ts` files. User operations are `actions/action*.ts(x)`, shared by shortcuts, menus, command palette and API.
- Rendering is layered under `renderer/`: `staticScene.ts` (elements), `interactiveScene.ts` (selection, handles, collaborators), `staticSvgScene.ts` (SVG export).
- Element model, `Scene`, binding, arrows, frames, text live in `packages/element`; undo/redo and change tracking in `packages/history` (`store.ts`, delta-based). Mutate elements via `mutateElement`/`scene.mutateElement`, never by assigning fields, so versions and the store stay consistent.
- Math code uses the `Point` type from `packages/math/src/types.ts`, not `{ x, y }`.
- Import/export/restore/collab reconcile: `packages/excalidraw/data/`. Add UI strings to `locales/en.json` only; other locales are Crowdin-managed (see AGENTS.md).
- Tests: Vitest + jsdom; editor tests in `packages/excalidraw/tests/` with helpers in `tests/helpers/` (`ui.ts`, `api.ts`). Snapshots are committed.
