package paths

import (
	"os"
	"path/filepath"
	"runtime"
)

func FindRoot() (string, error) {
	if v := os.Getenv("NESTBOX_ROOT"); v != "" {
		return filepath.Abs(v)
	}

	exe, err := os.Executable()
	if err == nil {
		if resolved, err := filepath.EvalSymlinks(exe); err == nil {
			exe = resolved
		}
		dir := filepath.Dir(exe)
		if looksLikeRoot(dir) {
			return dir, nil
		}
	}

	cwd, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for d := cwd; ; d = filepath.Dir(d) {
		if looksLikeRoot(d) {
			return d, nil
		}
		parent := filepath.Dir(d)
		if parent == d {
			break
		}
	}
	return cwd, nil
}

func looksLikeRoot(dir string) bool {
	if st, err := os.Stat(filepath.Join(dir, "config", "nestbox.json")); err == nil && !st.IsDir() {
		return true
	}
	if st, err := os.Stat(filepath.Join(dir, "content")); err == nil && st.IsDir() {
		return true
	}
	return false
}

func KiwixBinary(root string) string {
	osName, arch := runtime.GOOS, runtime.GOARCH
	dir := filepath.Join(root, "app", "services", "kiwix", osName+"-"+arch)
	name := "kiwix-serve"
	if osName == "windows" {
		name += ".exe"
	}
	return filepath.Join(dir, name)
}
