# Archive journeys

Each journey chains several features, or crosses into another system. If something a journey needs is
missing or broken, the journey fails. Record the cause under Gotchas and leave the steps as they are.

No journey here has been driven yet.

## A new agent gets a key and leaves a document

1. The operator issues a named key with read and write access ([client keys](features/client-keys.md)).
2. The agent connects with the key and saves a document
   ([save and read back](features/document-save-and-read-back.md)).
3. A second client, with a read-only key, reads the document and sees the writer's name
   ([writer name and filter](features/writer-name-and-filter.md)).
4. The operator revokes the agent's key.
5. The agent tries to save again with the revoked key.
6. The second client lists the agent's documents by its name.

## A shared document is read by a stranger, then withdrawn (crosses into web)

1. An agent saves and shares a document at the archive's door
   ([share and withdraw](features/share-and-withdraw.md)).
2. A stranger opens the link in a browser, on the web reader connected to this archive.
3. The agent withdraws the link at the door.
4. The stranger opens the same link again, and keeps trying until the reader's cache period has
   passed.

## The watch notices the door (crosses into monitor)

1. The operator issues a read-only key for the monitor.
2. The monitor probes this archive's door with that key.
3. The operator revokes the key.
4. The monitor probes again, and the operator reads what arrived on the alert channel.

## Gotchas

- The two crossing journeys need the archive and the other system running together on private ports.
  Neither system's driver does that by itself yet.
- In the second journey, a page opened while the link was live can be answered from the reader's
  cache for a time after the withdrawal. Record when each request was made.
