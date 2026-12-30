# AST audit data — baseline b937513

Read-only audit input for commit `b93751331bd12a7b7e32db38946447afdaf5383e`.

## Files

- [summary.json](./summary.json) — original AST summary.
- [compiler-diagnostics.json](./compiler-diagnostics.json) — compiler diagnostics (zero).
- [call-graph-unresolved.json.gz](./call-graph-unresolved.json.gz) — lossless gzip-compressed JSON containing the original `count`, `unresolved`, and all 220 `unresolvedEdges` records from the original `call-graph.json`.

The original full `call-graph.json` contains 44,740 edges and is about 22.4 MB pretty-printed. To avoid adding a large generated file to the coordination branch, this publication contains the complete unresolved-edge subset required for the requested classification; resolved edges are not included.

## Decode

```sh
gzip -dc call-graph-unresolved.json.gz > call-graph-unresolved.json
```

## Baseline metadata

- Source commit: `b93751331bd12a7b7e32db38946447afdaf5383e`
- TypeScript: `5.9.3`
- Source files: `610`
- Calls: `44,740`
- Unresolved calls: `220`
- Store data callsites: `362`
- Store factory calls: `416`
- Route roots: `180`
- Routes reaching store: `53`

This is audit evidence only. It does not classify the calls or establish the absence/presence of a vulnerability.
