---
stability: FEATURE_SPEC
last_validated: 2026-10-12
prd_version: 1.0.1
functional_group: ARCH
---

# Use Cases: Cloud Archive Availability (ARCH)

| ID | Title | Description |
|----|-------|-------------|
| UC-ARCH-01 | Open a circulating share link | A reader opens a link at any hour and gets the document with its figures, no matter what is off at the owner's home. |
| UC-ARCH-02 | Work the cockpit with every home machine off | Everything the operator does today, served entirely by the cloud archive, with the device-asleep states gone. |
| UC-ARCH-03 | Work through the agent door with no home machine | A terminal agent uses the same tools by the same names; saves become findable by meaning through remote embeddings. |
| UC-ARCH-04 | Read the archive on a phone browser | After the app freeze, the phone browser is the phone reading surface. |
| UC-ARCH-05 | Update one product without breaking the other, and hear about it fast | Independent updates with the previous version kept serving, and an outside-in health watch. |

---

## UC-ARCH-01: Open a circulating share link

A reader who was sent a link — or got it second-hand — opens it at any hour and gets the document with its figures. Nothing at the owner's home is in the path, and the address never changes. Covers FR-01 and the public half of FR-05.

**Acceptance Criteria**

- ☐ Reader can open a share link sent before the split and see the same document, with its figures, at the same address, with every home machine switched off
- ☐ Reader can see the link's preview card unchanged in a chat app before opening the link
- ☐ Reader can see the calm withdrawn page when the operator has withdrawn the link, visually and verbally distinct from any temporary-failure page
- ☐ Reader can see a plain temporary-failure page that says to try again shortly and names no device, no owner, and no product name when the archive itself is briefly unavailable

---

## UC-ARCH-02: Work the cockpit with every home machine off

The operator signs in and does everything he does today — browse, search, read, share, withdraw — served entirely by the cloud archive, with the device-asleep states gone. Covers FR-02, FR-06, and the cockpit half of FR-05.

**Acceptance Criteria**

- ☐ Operator can sign in, browse, search, read, share, and withdraw documents with every home machine switched off, with the archive serving every one of those reads itself
- ☐ Operator can open the Library, a document, and Chats and see no device name, sleep state, or last-seen device time on any screen
- ☐ Operator can see sign-in trouble, with an offer to sign in, when the browser session is refused, before any archive call
- ☐ Operator can see one plain archive-failure state with a Retry button when the archive itself fails, including a valid browser session whose archive credential or binding is refused
- ☐ Operator can watch a withdrawn link stop opening within the stated, checkable time bound on the new archive
- ☐ Operator can see the empty-Library state worded without offering to start a research run when the archive holds no documents

---

## UC-ARCH-03: Work through the agent door with no home machine

A terminal agent searches, reads, saves, and shares at the cloud archive using the same tools by the same names, and its saves become findable by meaning through remote embeddings. Covers FR-03 and FR-04.

**Acceptance Criteria**

- ☐ Terminal agent can search, read, save, and share through the agent door with every home machine switched off, calling the same tools by the same names and getting the same shapes of result
- ☐ Operator can point his machines at the new archive with a one-time change of address and key, after which the agent's tools work unchanged
- ☐ Terminal agent can find a document it saved by meaning, with no home machine running, because the archive creates search vectors with a remote embedding service
- ☐ Terminal agent can get a plain failure naming the reason when a save does not land, so a document is never lost silently

---

## UC-ARCH-04: Read the archive on a phone browser

After the app freeze, the phone browser is the phone reading surface: find and read documents with figures, away from home. Covers FR-07.

**Acceptance Criteria**

- ☐ Operator can find a document by search in a phone browser, away from home, with home machines switched off
- ☐ Operator can read a document with its figures at phone width in the browser
- ☐ Operator can reach the archive from the phone browser with the phone app switched off
- ☐ Operator can see the plain archive-failure banner at phone width when the archive is briefly unavailable

---

## UC-ARCH-05: Update one product without breaking the other, and hear about it fast

Each product updates on its own with the previous version kept serving, and a health watch probes from outside so trouble is minutes old, not days. Covers FR-30 and FR-31.

**Acceptance Criteria**

- ☐ Operator can update Fulcrum while a share link keeps opening during and after the update
- ☐ Operator can see the previous version keep serving when an archive update fails
- ☐ Operator can be told within minutes, by a health watch probing from outside, when the public pages or the agent door stop serving correctly
- ☐ Operator can be told within minutes when the public pages serve wrong content while still answering successfully
