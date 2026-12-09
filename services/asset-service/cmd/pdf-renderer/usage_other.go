//go:build !linux

package main

import "os"

// usage: the renderer only ships for Linux; elsewhere peak memory is not reported.
func usage(ps *os.ProcessState) (cpuMs, peakRSSKB int64) {
	return (ps.UserTime() + ps.SystemTime()).Milliseconds(), 0
}
