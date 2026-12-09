// analytics-sink reads analytics-events in its own consumer group and only decodes each record.
package main

import (
	"reddit-messaging/gen"
	"reddit-messaging/internal"
)

func main() { internal.Consume("analytics-events", "analytics-sink", &gen.AnalyticsEvent{}) }
