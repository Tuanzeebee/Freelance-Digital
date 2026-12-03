//go:build linux

package main

import (
	"os"
	"syscall"
)

// usage: CPU time and peak resident memory (KiB) of a finished child.
func usage(ps *os.ProcessState) (cpuMs, peakRSSKB int64) {
	cpuMs = (ps.UserTime() + ps.SystemTime()).Milliseconds()
	if ru, ok := ps.SysUsage().(*syscall.Rusage); ok {
		peakRSSKB = ru.Maxrss
	}
	return cpuMs, peakRSSKB
}
