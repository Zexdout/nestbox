//go:build !windows

package kiwix

import "os/exec"

func hideWindow(_ *exec.Cmd) {}
