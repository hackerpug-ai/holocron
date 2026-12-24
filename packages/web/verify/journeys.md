# Web journeys

Each journey chains several features, or crosses into another system. If something a journey needs is
missing or broken, the journey fails. Record the cause under Gotchas and leave the steps as they are.

No journey here has been driven yet.

## From an agent's document to a stranger and back (crosses into archive)

1. An agent delivers a document with a figure at the archive's door.
2. The operator signs in and finds it in the Library by its writer
   ([writer filter](features/library-writer-filter.md)).
3. The operator opens it and turns the public link on
   ([share switch](features/library-share-switch.md)).
4. A stranger opens the link and reads the document with its figure
   ([shared document](features/shared-document-with-figure.md)).
5. The operator turns the link off.
6. The stranger opens the same link, and keeps trying until the cache period has passed
   ([withdrawn link](features/withdrawn-link.md)).

## One agent is cut off, its work remains (crosses into archive)

1. Two agents save documents.
2. The operator narrows the Library to the first agent.
3. The operator revokes that agent's key with `bin/holo clients revoke … --local`.
4. The operator reloads the Library, still narrowed to that agent, and opens one of its documents.
5. The first agent tries to save another document.

## The archive stops while people are reading (crosses into archive)

1. A stranger opens one shared link. A second shared link stays unopened.
2. The archive process is stopped.
3. The stranger opens both links.
4. The operator opens the Library.
5. The archive is started again, and both people reload.

## Gotchas

- The first journey needs a figure that appears in the document's text. The door does not return
  figure ids, so step 1 needs the read described in the shared-document feature.
- In the first journey, step 6 can be answered from the cache for a time. Record when each request
  was made.
- All three journeys need the web Worker and the archive running together.
