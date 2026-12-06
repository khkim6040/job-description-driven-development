// cgroupstat prints, every 100ms, the VM's CPU pressure and each Docker container's CPU usage and
// CPU pressure (PSI "some" total, in µs): the time at least one of its tasks was runnable but
// waiting for a CPU. Needs the host cgroup tree mounted at /sys/fs/cgroup.
package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func main() {
	for range time.Tick(100 * time.Millisecond) {
		var b strings.Builder
		fmt.Fprintf(&b, "cg t_ms=%d vm=%d", time.Now().UnixMilli(), field("/proc/pressure/cpu", "some", "total="))
		paths, _ := filepath.Glob("/sys/fs/cgroup/docker/*/cpu.pressure")
		for _, p := range paths {
			dir := filepath.Dir(p)
			if id := filepath.Base(dir); len(id) == 64 {
				fmt.Fprintf(&b, " %s=%d,%d", id[:12], field(dir+"/cpu.stat", "usage_usec", " "), field(p, "some", "total="))
			}
		}
		fmt.Println(b.String())
	}
}

// field returns the integer after marker on the line of path that starts with prefix.
func field(path, prefix, marker string) int64 {
	data, _ := os.ReadFile(path)
	for _, line := range strings.Split(string(data), "\n") {
		if strings.HasPrefix(line, prefix) {
			i := strings.LastIndex(line, marker)
			n, _ := strconv.ParseInt(line[i+len(marker):], 10, 64)
			return n
		}
	}
	return 0
}
