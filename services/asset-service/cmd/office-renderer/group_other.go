//go:build !linux

package main

import "os/exec"

// office-renderer only runs on Linux; these let the package build elsewhere.
func inGroup(*exec.Cmd) {}

func killGroup(cmd *exec.Cmd) {
	if cmd.Process != nil {
		_ = cmd.Process.Kill()
	}
}
