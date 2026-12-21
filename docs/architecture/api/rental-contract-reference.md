# Rental Contract Reference API (§24)

Part of the API design, split out of [`api-design.md`](../api-design.md) (Etappe 1, VC-X-89; Entscheidung des Projektinhabers, 2026-12-10, `weiterfuehrung.md` §6.1 E3). The section numbers stay as they were; `api-design.md` keeps an entry with the old anchor for each of them.

| Section | Title |
|---|---|
| [§24](#24-rental-contract-reference-api) | Rental Contract Reference API |

---

# 24. Rental Contract Reference API

Concrete rental relationship references MRE Tenant + Lease Definition.

### Queries

```text
GET /api/v1/rental-contract-references
GET /api/v1/rental-contract-references/{id}
```

### Commands

```text
POST /api/v1/rental-contract-references/link
POST /api/v1/rental-contract-references/{id}/refresh
```
