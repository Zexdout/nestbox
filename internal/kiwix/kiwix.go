package kiwix

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Process struct {
	Port    int
	BaseURL string
	cmd     *exec.Cmd
	mu      sync.Mutex
}

type SuggestHit struct {
	Title  string
	Path   string
	Kind   string
	BookID string
}

func Start(bin string, zimFiles []string, parentPID int) (*Process, error) {
	if bin == "" {
		return nil, fmt.Errorf("kiwix-serve binary not specified")
	}
	if _, err := os.Stat(bin); err != nil {
		return nil, fmt.Errorf("kiwix-serve not found at %s", bin)
	}
	if len(zimFiles) == 0 {
		return nil, fmt.Errorf("no ZIM files to serve")
	}

	port, err := freePort()
	if err != nil {
		return nil, err
	}

	args := []string{
		"--address=127.0.0.1",
		"--port=" + strconv.Itoa(port),
		"--urlRootLocation=/wiki",
		"--blockexternal",
		"--nodatealiases",
		"--skipInvalid",
		"--nolibrarybutton",
		"--attachToProcess=" + strconv.Itoa(parentPID),
	}
	args = append(args, zimFiles...)

	cmd := exec.Command(bin, args...)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	hideWindow(cmd)

	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start kiwix-serve: %w", err)
	}

	p := &Process{
		Port:    port,
		BaseURL: fmt.Sprintf("http://127.0.0.1:%d/wiki", port),
		cmd:     cmd,
	}
	if err := p.waitReady(20 * time.Second); err != nil {
		_ = p.Stop()
		return nil, err
	}
	return p, nil
}

func (p *Process) Stop() error {
	if p == nil {
		return nil
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.cmd == nil || p.cmd.Process == nil {
		return nil
	}
	err := p.cmd.Process.Kill()
	_, _ = p.cmd.Process.Wait()
	p.cmd = nil
	return err
}

func (p *Process) Alive() bool {
	if p == nil {
		return false
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.cmd != nil && p.cmd.Process != nil
}

func (p *Process) waitReady(timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	client := &http.Client{Timeout: 2 * time.Second}
	var last error
	for time.Now().Before(deadline) {
		if p.cmd.ProcessState != nil && p.cmd.ProcessState.Exited() {
			return fmt.Errorf("kiwix-serve exited during startup")
		}
		resp, err := client.Get(p.BaseURL + "/")
		if err == nil {
			_, _ = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			if resp.StatusCode < 500 {
				return nil
			}
			last = fmt.Errorf("kiwix-serve status %d", resp.StatusCode)
		} else {
			last = err
		}
		time.Sleep(150 * time.Millisecond)
	}
	if last == nil {
		last = fmt.Errorf("timeout")
	}
	return fmt.Errorf("kiwix-serve did not become ready: %w", last)
}

func (p *Process) Suggest(bookID, term string, count int) ([]SuggestHit, error) {
	if p == nil {
		return nil, fmt.Errorf("kiwix is not running")
	}
	if count <= 0 {
		count = 20
	}
	q := url.Values{}
	q.Set("content", bookID)
	q.Set("term", term)
	q.Set("count", strconv.Itoa(count))
	resp, err := http.Get(p.BaseURL + "/suggest?" + q.Encode())
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("suggest: status %d", resp.StatusCode)
	}
	return parseSuggest(bookID, body)
}

func (p *Process) SearchXML(bookID, pattern string) ([]SuggestHit, error) {
	if p == nil {
		return nil, fmt.Errorf("kiwix is not running")
	}
	q := url.Values{}
	q.Set("pattern", pattern)
	q.Set("books.name", bookID)
	q.Set("format", "xml")
	q.Set("pageLength", "15")
	resp, err := http.Get(p.BaseURL + "/search?" + q.Encode())
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("search: status %d", resp.StatusCode)
	}
	return parseSearchXML(bookID, body)
}

type suggestItem struct {
	Value string `json:"value"`
	Label string `json:"label"`
	Kind  string `json:"kind"`
	Path  string `json:"path"`
}

func parseSuggest(bookID string, body []byte) ([]SuggestHit, error) {
	var items []suggestItem
	if err := json.Unmarshal(body, &items); err != nil {
		var wrapped struct {
			Suggestions []suggestItem `json:"suggestions"`
		}
		if err2 := json.Unmarshal(body, &wrapped); err2 != nil {
			return nil, err
		}
		items = wrapped.Suggestions
	}
	var hits []SuggestHit
	for _, it := range items {
		title := html.UnescapeString(it.Value)
		if title == "" {
			title = html.UnescapeString(it.Label)
		}
		if title == "" {
			continue
		}
		kind := it.Kind
		if kind == "" {
			kind = "title"
		}
		hits = append(hits, SuggestHit{
			Title:  title,
			Path:   it.Path,
			Kind:   kind,
			BookID: bookID,
		})
	}
	return hits, nil
}

type searchXML struct {
	XMLName xml.Name `xml:"rss"`
	Items   []struct {
		Title string `xml:"title"`
		Link  string `xml:"link"`
	} `xml:"channel>item"`
}

type searchResultsXML struct {
	XMLName xml.Name `xml:"results"`
	Items   []struct {
		Title string `xml:"title"`
		Path  string `xml:"path"`
		Link  string `xml:"link"`
	} `xml:"result"`
}

func parseSearchXML(bookID string, body []byte) ([]SuggestHit, error) {
	var rss searchXML
	if err := xml.Unmarshal(body, &rss); err == nil && len(rss.Items) > 0 {
		hits := make([]SuggestHit, 0, len(rss.Items))
		for _, it := range rss.Items {
			hits = append(hits, SuggestHit{
				Title:  it.Title,
				Path:   pathFromLink(it.Link),
				Kind:   "search",
				BookID: bookID,
			})
		}
		return hits, nil
	}
	var alt searchResultsXML
	if err := xml.Unmarshal(body, &alt); err == nil && len(alt.Items) > 0 {
		hits := make([]SuggestHit, 0, len(alt.Items))
		for _, it := range alt.Items {
			path := it.Path
			if path == "" {
				path = pathFromLink(it.Link)
			}
			hits = append(hits, SuggestHit{
				Title:  it.Title,
				Path:   path,
				Kind:   "search",
				BookID: bookID,
			})
		}
		return hits, nil
	}
	return nil, nil
}

func pathFromLink(link string) string {
	u, err := url.Parse(link)
	if err != nil {
		return ""
	}
	parts := strings.SplitN(strings.TrimPrefix(u.Fragment, ""), "/", 2)
	if u.Fragment != "" {
		if len(parts) == 2 {
			return parts[1]
		}
		return ""
	}
	const marker = "/content/"
	i := strings.Index(u.Path, marker)
	if i < 0 {
		return strings.TrimPrefix(u.Path, "/")
	}
	rest := u.Path[i+len(marker):]
	_, path, ok := strings.Cut(rest, "/")
	if !ok {
		return ""
	}
	return path
}

func freePort() (int, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port, nil
}
