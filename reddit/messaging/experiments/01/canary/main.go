// Canary: sleeps 1ms in a loop on one OS thread and logs every wake-up that came 5ms or more
// late. It does no work, so a late wake-up means the VM had no CPU for it at that moment.
package main

import (
	"fmt"
	"time"
)

func main() {
	for {
		t := time.Now()
		time.Sleep(time.Millisecond)
		if late := time.Since(t) - time.Millisecond; late >= 5*time.Millisecond {
			fmt.Printf("late start_ms=%d late_ms=%.1f\n", t.UnixMilli(), float64(late.Microseconds())/1000)
		}
	}
}
