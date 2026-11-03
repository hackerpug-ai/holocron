---
flow_id: FLOW-HIVE04-silent-host-no-counts
service: cli
feature: UC-HIVE-04
priority: P0
type: error_handling
tier: holdout
scope: task
---

# A silent host never reads as zero waiting

With HOLO_HIVE_HOST set to the host's alias and two finished runs waiting on the host, cut the host off the network. On the operator machine, holo hive status --json and holo hive deliveries --json each name that host as unreachable, exit non-zero, and print no waiting or failed count at all: not zero, and not the cockpit's last report. Unset HOLO_HIVE_HOST and run both again: each answers host_not_set and prints no counts. Control: restore the host and the setting, and deliveries reports the two waiting runs.
