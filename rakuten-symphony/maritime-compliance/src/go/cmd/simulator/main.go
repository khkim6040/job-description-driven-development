// simulator stands in for the ship's computer-based systems: it emits the five audit event kinds
// UR E27 4.1 item 13 lists and posts each one to the onboard collector.
//
// Its clock is simulated. SPEED_FILE holds a multiplier that experiments/01/run.py rewrites: 1 in
// normal operation, 144 while the link is down so that 12 hours of events fit in 5 minutes, 0 to
// stop. Event timestamps advance with the simulated clock.
package main

import (
	"bytes"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

var kinds = []string{"access_control", "operating_system_event", "backup_restore", "configuration_change", "loss_of_communication"}

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func speed(path string) float64 {
	b, err := os.ReadFile(path)
	if err != nil {
		return 1
	}
	v, err := strconv.ParseFloat(strings.TrimSpace(string(b)), 64)
	if err != nil || v < 0 {
		return 1
	}
	return v
}

// event returns one JSON object of exactly size bytes.
func event(n int, ts time.Time, size int) []byte {
	head := fmt.Sprintf(`{"source":"cbs-%02d","type":"%s","ts":"%s","pad":"`, n%8, kinds[n%len(kinds)], ts.UTC().Format(time.RFC3339Nano))
	pad := size - len(head) - 2
	if pad < 0 {
		pad = 0
	}
	return []byte(head + strings.Repeat("x", pad) + `"}`)
}

func main() {
	url := env("COLLECTOR_URL", "http://ship-agent:8080/events")
	rate, _ := strconv.ParseFloat(env("RATE", "1"), 64)
	size, _ := strconv.Atoi(env("EVENT_BYTES", "500"))
	speedFile := env("SPEED_FILE", "/runs/speed")
	os.MkdirAll(env("RUN_DIR", "."), 0o755)
	out, err := os.Create(env("RUN_DIR", ".") + "/simulator.csv")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Fprintln(out, "ts,sim_seconds,speed,generated,accepted,rejected,failed")

	client := &http.Client{Timeout: 5 * time.Second}
	start := time.Now()
	last, lastLog := start, start
	var sim, due float64
	var generated, accepted, rejected, failed int
	for range time.Tick(50 * time.Millisecond) {
		now := time.Now()
		sp := speed(speedFile)
		dt := now.Sub(last).Seconds() * sp
		last = now
		sim += dt
		due += dt * rate
		for ; due >= 1; due-- {
			generated++
			resp, err := client.Post(url, "application/json", bytes.NewReader(event(generated, start.Add(time.Duration(sim*float64(time.Second))), size)))
			switch {
			case err != nil:
				failed++
			case resp.StatusCode == http.StatusOK:
				accepted++
			default:
				rejected++
			}
			if err == nil {
				resp.Body.Close()
			}
		}
		if now.Sub(lastLog) >= time.Second {
			lastLog = now
			fmt.Fprintf(out, "%.3f,%.1f,%g,%d,%d,%d,%d\n", float64(now.UnixMilli())/1000, sim, sp, generated, accepted, rejected, failed)
		}
	}
}
