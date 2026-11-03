---
flow_id: J-MIGRATION-WATCH
service: migration
feature: J-MIGRATION-WATCH
priority: P0
type: happy_path
tier: visible
scope: journey
covers_ucs: [UC-MIGR-01, UC-MIGR-04]
---

# Run and watch the data migration

The operator reads a plain inventory before anything moves. Counts match after the copy, and parity searches find their known documents before the switch. The way back is readable and rehearsed. The finish line is declared only after the survivor research and restart check pass on the hive's host, a backup of the hive's database has restored, and every device row newer than the copy's watermark is copied. It then reads 'migration complete' with a keep-until date and the device data files' path and size. The old system's services are switched off on purpose, and its data files stay on disk.
