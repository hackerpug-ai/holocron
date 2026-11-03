---
flow_id: FLOW-MIGR04-finish-line-checkable
service: migration
feature: UC-MIGR-04
priority: P2
type: boundary
tier: holdout
scope: task
---

# Each unmet survivor condition alone holds back 'migration complete'

On the rehearsal stack after the switch, first meet every finish-line condition: the survivor research and restart check passed on the hive's host, a backup of the hive's database has restored, and every device row newer than the copy's recorded watermark has been copied. Asking for the finish line then prints 'migration complete' with a keep-until date and the device data files' path and size, and those files are still on disk. Reset, then leave exactly one condition unmet at a time: first the backup never restored, then one device row newer than the watermark left uncopied, then the survivor check not yet run. In each of the three runs, no 'migration complete' and no keep-until date is recorded, and the device's database is still whole.
