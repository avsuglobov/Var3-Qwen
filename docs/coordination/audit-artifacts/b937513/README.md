# AST audit data — baseline b937513

Read-only audit input for commit `b93751331bd12a7b7e32db38946447afdaf5383e`.

## Published files

- [summary.json](./summary.json) — original AST summary.
- [compiler-diagnostics.json](./compiler-diagnostics.json) — compiler diagnostics (zero).
- [call-graph-unresolved.json.gz](./call-graph-unresolved.json.gz) — lossless gzip-compressed JSON containing the original `count`, `unresolved`, and all 220 `unresolvedEdges` records from the original `call-graph.json`.

The compressed unresolved-call file can be decoded with:

```sh
gzip -dc call-graph-unresolved.json.gz > call-graph-unresolved.json
```

## Source artifact

- GitHub Actions run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530
- Original artifact ID: `18218926717`
- Original artifact name: `core-ast-b937513`
- Original ZIP SHA-256: `db86af2e3d5f2f48e2d76322b3f66454e0e7322ff3abc2af8307f3c9caea2052`

The original archive contains eight JSON files. The full `call-graph.json` has 44,740 edges and is about 22.4 MB pretty-printed. To avoid adding a large generated file to the coordination branch, this publication includes the complete unresolved-edge subset required to classify all 220 unresolved calls, but not the 44,520 resolved edges. The other original AST JSON files remain available in the Actions artifact above.

## Baseline metadata

- Source commit: `b93751331bd12a7b7e32db38946447afdaf5383e`
- TypeScript: `5.9.3`
- Source files: `610`
- Calls: `44,740`
- Unresolved calls: `220` (preliminary file-level triage: 60 production, 160 tests; verify independently)
- Store data callsites: `362`
- Store factory calls: `416`
- Route roots: `180`
- Routes reaching store: `53`

This is audit evidence only. It does not classify the calls or establish the absence/presence of a vulnerability.
