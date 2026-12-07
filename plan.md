# Plan (SAMPLE change: your message still had the "[your change, in two lines]" placeholder)

## Context

Sample change, in two lines:

> Add a "Select same type" action that selects every non-deleted, unlocked element sharing the type of the current selection (e.g. all rectangles). It is available from the element context menu and the command palette, with the shortcut Ctrl/Cmd+Shift+A.

Paths are relative to `packages/excalidraw/` unless noted. Tell me the real change and I will redo this.

## Slices

### Slice A: action logic (new files only)

- Files: `actions/actionSelectSameType.ts` (new), `actions/actionSelectSameType.test.tsx` (new), `actions/index.ts` (one export line), `actions/types.ts` (add `"selectSameType"` to `ActionName`).
- Failing tests first, in `actionSelectSameType.test.tsx`:
  1. Two rectangles and one ellipse, rectangle selected, action run: both rectangles end up selected. Fails because the action doesn't exist.
  2. Locked and deleted rectangles are not selected. **May pass for the wrong reason:** if the first test fails, so does this one. Write it so it also asserts the positive selection.
  3. Bound text (`containerId` set) is skipped, matching `actionSelectAll`.
  4. Empty selection: `predicate` is false and `perform` returns `false`.
  5. Undo restores the previous selection (`CaptureUpdateAction`).
- Snapshots: none.

### Slice B: shortcut and strings (independent of A at file level)

- Files: `actions/shortcuts.ts` (add `selectSameType` to `ShortcutName` and the map), `locales/en.json` (`labels.selectSameType`). No other locale files, since Crowdin owns them.
- Failing tests first: add a case to an existing shortcut or locale test, or a small new test. It asserts `getShortcutFromShortcutName("selectSameType")` is non-empty and `en.json` has the label. Both fail today.
- Snapshots: none.
- Note: B needs the `"selectSameType"` name from A to typecheck. Land the A/B type-only edit first (see Parallelism).

### Slice C: wiring into menus (touches App.tsx and snapshots)

- Files: `components/App.tsx` (import, plus the element context-menu array near the `actionSelectAllElementsInFrame` entry), `components/CommandPalette/CommandPalette.tsx` (next to the `actionManager.actions.selectAll` entry), `tests/contextmenu.test.tsx` (extend `expectedContextMenuItems` in "shows context menu for element").
- Snapshot file: `tests/__snapshots__/contextmenu.test.tsx.snap`. It embeds the `contextMenu` items in `appState`, 10 occurrences of the neighbouring `selectAllElementsInFrame` entry, so every element-menu test snapshot changes. Review that the diff only adds the new item.
- Failing tests first:
  1. "shows context menu for element" expects `selectSameType`. Fails today.
  2. Command palette test: the entry appears when a shape is selected. Fails today.
  3. **Test that the item is absent from the canvas (no-selection) context menu: this passes already.** It only guards against a wrong placement later.
- Snapshots are regenerated with `pnpm test:update`. Treat them as an output of the implementation, not a failing test to write.

### Slice D: keyboard handling and docs (optional)

- Files: `tests/selection.test.tsx` (new shortcut test). `excalidraw-app/` needs no change.
- Failing test first: pressing Ctrl/Cmd+Shift+A with a rectangle selected selects the other rectangles. Fails today.
- Snapshots: this test should not add any. If it uses `checkpoint`, `tests/__snapshots__/selection.test.tsx.snap` would gain entries, so avoid `checkpoint` in the new test.

## Parallelism

- A, B and D share no files, so they can be built in parallel.
- C shares `ActionName` with A only through types. It edits `App.tsx`, the CommandPalette and the contextmenu snapshot, which no other slice touches.
- Shared dependency: the `"selectSameType"` name in `actions/types.ts`. Add that one line first, then A, B, C and D can run concurrently.
- C should merge last, because its snapshot update needs the real action object from A.
- Do not run `pnpm test:update` in parallel agents: it rewrites snapshot files across the repo. Run it once, after merging.

## Verification

1. `pnpm test:typecheck`
2. `pnpm fix`, then `pnpm test:code` and `pnpm test:other`
3. `pnpm test:app packages/excalidraw/actions/actionSelectSameType.test.tsx --watch=false`, then `pnpm test:update` and review the `contextmenu.test.tsx.snap` diff
4. `pnpm start`: right-click a rectangle, use "Select same type", check the command palette entry and the shortcut
