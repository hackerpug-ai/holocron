# Monitor journeys

Each journey chains several features, or crosses into another system. If something a journey needs is
missing or broken, the journey fails. Record the cause under Gotchas and leave the steps as they are.

No journey here has been driven yet.

## An outage from start to finish

1. The operator runs the status command and sees the state of the watch
   ([status command](features/status-command.md)).
2. The public page breaks. The operator receives a message
   ([page alerts](features/page-alerts.md)).
3. The operator runs the status command again while the page is broken.
4. The page is repaired. The operator receives another message.
5. The daily sign of life arrives, and its counts include the outage
   ([heartbeat](features/heartbeat.md)).

## The door breaks but the page does not (crosses into archive)

1. The monitor watches a healthy page and a healthy archive door.
2. The operator revokes the monitor's key at the archive.
3. The operator receives a message about the door ([door alerts](features/door-alerts.md)).
4. The operator opens the public page and it still works.
5. The operator issues a new key and installs it in the monitor.
6. The operator receives another message.

## The watched page is the real reader (crosses into web)

1. An agent shares a document whose text contains the marker the monitor looks for.
2. The monitor probes that document's page on the web reader.
3. The agent withdraws the document.
4. The monitor keeps probing until the reader's cache period has passed, and the operator receives a
   message.

## Gotchas

- Keep steps 1 and 3 of the first journey. Both must use the [local status command](features/status-command.md#how-to-get-to-it)
  with the same state folder and secret names as the monitor under test.
- The third journey needs a web build and an archive running beside the monitor. That is heavy for a
  machine with little memory.
