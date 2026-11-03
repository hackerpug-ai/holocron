---
stability: FEATURE_SPEC
last_validated: 2026-11-03
prd_version: 2.1.0
functional_group: CLIENT
---

# Use Cases: Client Identity and Writer Attribution (CLIENT)

| ID | Title | Description |
|----|-------|-------------|
| UC-CLIENT-01 | Manage client access: list, issue, revoke | Every authorized client visible, keys issued scoped and shown once, one client revocable alone. |
| UC-CLIENT-02 | See which client wrote each document | Writer attribution in the cockpit only; pre-split documents say so honestly. |

---

## UC-CLIENT-01: Manage client access: list, issue, revoke

The operator CLI, authorized by a Cloudflare account, lists clients, issues scoped keys, and revokes one client alone. Ordinary archive clients have no management authority. Revocation applies on the next request. Covers FR-09, FR-10, and FR-11's key scope.

**Acceptance Criteria**

- ☐ Operator can list every authorized client with its name, what it may do, and when it was last used
- ☐ Operator can issue a key scoped to a named purpose and see the secret exactly once
- ☐ Operator can revoke one client's access without touching any other client
- ☐ Operator can replay a revoked key and see it refused with a refusal naming the key and a reason a human can act on, within the stated time bound
- ☐ Operator can issue Fulcrum a key scoped to push, search, and read that can never share, withdraw, or delete
- ☐ Operator can see a key issue refused, with a plain reason naming the existing client, when he gives a name another client already has

---

## UC-CLIENT-02: See which client wrote each document

Every document names the client that created it, in the cockpit only. Later edits preserve that creation writer, including a null pre-split writer. Covers FR-08.

**Acceptance Criteria**

- ☐ Operator can see the client that wrote a document on its Library row and in the document header
- ☐ Operator can filter the Library to documents written by Fulcrum
- ☐ Operator can read "writer not recorded (before the split)" on documents written before the split, never a guess
- ☐ Terminal agent can see its own name on the document it just saved
