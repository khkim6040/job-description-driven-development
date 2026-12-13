// search-indexer reads post-events in its own consumer group and only decodes each record.
package main

import (
	"reddit-messaging/gen"
	"reddit-messaging/internal"
)

func main() { internal.Consume("post-events", "search-indexer", &gen.PostEvent{}) }
