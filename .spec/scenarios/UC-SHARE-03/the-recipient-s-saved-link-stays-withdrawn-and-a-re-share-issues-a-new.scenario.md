---
service: share-lifecycle
feature: UC-SHARE-03
priority: P0
type: happy_path
tier: visible
ac_ref: AC-5
test_tier: e2e
start_state: {"description": "A public document loaded and bookmarked in a second browser profile on a separate network host, confirmed showing the document before revocation", "seed_method": "public_api", "records": ["the second profile loaded the document and its 5 figures successfully before the revocation", "the document row reads `is_public = true` at that point"]}
action: {"actor": "user", "steps": ["Revoke the document from the Library row and wait past the 60-second bound", "Hard-reload the bookmark in the second profile", "Re-share the document from the Library row and capture the public URL the row now shows", "After the bound, reload the bookmark again and open the new URL in the second profile"]}
end_state: {"must_observe": ["the withdrawn page returned to the bookmark after the `60`-second bound", "`0` document content in that response body", "the Library row reading `Public` after the re-share, showing a `/d/<token>` URL whose token differs from the bookmarked one", "the new URL returning the document with all `5` figures within `60` seconds of the re-share", "the bookmark still returning the withdrawn page after the re-share, with `0` document content"], "must_not_observe": ["the document served to the bookmark from any cache layer after the bound", "the bookmark resolving to the document again after the re-share", "an empty page in place of the withdrawn state", "the new link staying dead past the bound"]}
negative_control: {"would_fail_if": ["the re-share reuses the withdrawn token, so the bookmark resolves to the document again", "revocation is a no-op on a warm edge, so the bookmark keeps serving the document", "the re-share mints a new token that the row does not show, so the operator hands over a dead link"]}
evidence: {"artifact_type": "api_response", "required_capture": true}
---

# The recipient's saved link stays withdrawn, and a re-share issues a new link

Have a second browser open the working link and bookmark it. Revoke the document. After the stated bound, that browser reloading the bookmark must get the withdrawn page rather than the document, including on a hard reload and from a second browser profile on another network host. Then re-share the document from the Library row. The row must show a new public URL whose token differs from the bookmarked one, and that new URL must resolve to the document within the same stated bound. The bookmark must keep returning the withdrawn page: revocation is permanent, so re-sharing never brings a withdrawn link back (operator decision, 2026-09-30).
