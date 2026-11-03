---
flow_id: FLOW-MIGR03-pause-bounded
service: migration
feature: UC-MIGR-03
priority: P1
type: boundary
tier: holdout
scope: task
---

# The write pause ends within ten minutes

During the staged cutover, from the moment the write pause starts, an agent tries store_document every 20 seconds and the cockpit tries a share every 20 seconds. Every attempt before the flip is refused with ARCHIVE_READ_ONLY, saying the archive is moving. The time from the first refusal to the first accepted save after the flip is 10 minutes or less. The first share attempted after the flip is accepted too, and no moving refusal appears after the flip.
