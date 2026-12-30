# Security review — SIM-309.2, attempt 1 (2026-12-30)

Code read only. No 🔴, no 🟡. SIM-309 findings 1 to 4: confirmed fixed.

- 🟢 The audit screen showed voters by display name only, which members choose themselves, so a voter could take a colleague's
  name. **Fixed after the review**: `personLabel` adds the first 8 characters of the member id. Tests and screenshot updated.

Checked without findings: Admin only (`withAuth`), super-admin grant, org scope, id validation, repeat and parallel calls, lock
order, audit in the same transaction, names query. Follow-up (older): posts do not re-check that the author is active.
