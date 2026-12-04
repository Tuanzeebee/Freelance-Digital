//go:build linux

package main

import (
	"os/exec"
	"syscall"
)

// inGroup starts cmd as the leader of a new process group, so the whole of LibreOffice
// (oosplash, soffice.bin and anything they fork) can be killed at once.
func inGroup(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} }

// killGroup sends SIGKILL to cmd's process group; harmless when it is already gone.
func killGroup(cmd *exec.Cmd) {
	if cmd.Process != nil {
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
}
