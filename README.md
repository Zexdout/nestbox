# Nestbox

Plug in. Open. Know.

An offline library that runs on this computer from a USB drive or a local checkout. No install, no account, no subscription, and no internet after the content is on disk.

Nestbox is a localhost Go server with a React portal. It launches [kiwix-serve](https://kiwix.org/) for Wikipedia and other ZIM libraries, and MapLibre for offline maps. The page also includes offline tools and classic games.

It listens only on `127.0.0.1`. Nothing is shared with the rest of the network.

## Run from source

You need Go 1.22+, Node.js, and curl. `make fetch-media` also needs Python 3.

```bash
make setup
make run
```

The browser should open [http://127.0.0.1:4780](http://127.0.0.1:4780). If it does not, open that address yourself.

`make setup` downloads kiwix-serve, a small English Wikipedia sample, offline maps for Oregon, Washington, Idaho, and California, and builds Nestbox. It does **not** download the preparedness libraries (about 8 GB). Fetch those separately when you want them:

```bash
make fetch-preparedness
```

Then start Nestbox again so the new ZIM files show up.

Public-domain literature, music, films, television, and sheet music are a separate download, about 80 GB:

```bash
make fetch-media
```

That fetches six Project Gutenberg literature libraries, the Musopen collection and a Chopin set, 17 public-domain films, Life with Elizabeth, and two Rocky Jones features, plus Mutopia scores marked Public Domain. An Archive item is skipped unless its metadata says it is public domain, which is why the unlabeled full Rocky Jones episode upload is not included. Some of the films are still copyrighted outside the United States. Start Nestbox again after the download.

Nestbox lite is a smaller library that stays at or under 10 GB:

```bash
make lite
```

Lite keeps the four state maps, Wikipedia Medicine, Appropedia, and the water, food, knots, survival-medicine, and post-disaster packs. It uses the 100-article Wikipedia sample and 100 public-domain PDF books from Project Gutenberg. It leaves out full Wikibooks, the large Wikipedia selection, music, films, television, and sheet music. `make fetch-lite` needs Python 3 and Google Chrome when a Gutenberg title has no official PDF.

### Make targets

| Target | What it does |
| --- | --- |
| `make setup` | kiwix-serve, Wikipedia sample, state maps, Nestbox binary |
| `make run` | Build the UI and start Nestbox |
| `make test` | Go tests |
| `make fetch-preparedness` | Medicine, Wikibooks, Appropedia, and the small survival packs |
| `make fetch-media` | Public-domain literature, music, films, television, and sheet music |
| `make dist` | USB launchers in `dist-usb/NESTBOX` |
| `make copy-drive VOLUME=/Volumes/Nestbox` | Copy launchers and the library onto an exFAT stick |
| `make public-download` | Build a cleaned library archive for a large-file host |
| `make lite` | Fetch the 10 GB Nestbox lite library and build launchers |
| `make copy-drive-lite VOLUME=/Volumes/Nestbox` | Copy Nestbox lite onto an exFAT stick |

State maps need the [pmtiles CLI](https://github.com/protomaps/go-pmtiles/releases). `fetch-maps` looks for it at `$HOME/sdk/pmtiles/pmtiles`, or set `PMTILES_BIN`. It extracts Oregon, Washington, Idaho, and California.

Set `FETCH_SIMPLE_ENGLISH=1` when running `scripts/fetch-zim.sh` if you also want Simple English Wikipedia.

## Content

Drop files in these folders and restart Nestbox.

| Folder | Format | What belongs here |
| --- | --- | --- |
| `content/wikipedia/` | `.zim` | Wikipedia snapshots from [Kiwix](https://download.kiwix.org/zim/wikipedia/) |
| `content/preparedness/` | `.zim` | Wikipedia Medicine, Wikibooks, Appropedia, water / food / disaster packs |
| `content/maps/` | `.pmtiles` | Offline maps for Oregon, Washington, Idaho, and California |
| `content/media/literature/` | `.zim` or `.pdf` | Project Gutenberg literature |
| `content/media/music/` | audio | Public-domain recordings |
| `content/media/movies/` | video | Public-domain films |
| `content/media/television/` | video | Public-domain television |
| `content/media/sheet-music/` | `.pdf` | Public-domain sheet music |

Search in the portal hits every ZIM at once, plus the built-in tools and games. Opening a card still uses the kiwix reader; maps open in the built-in MapLibre view.

## Tools and games

These stay inside the Nestbox page. They work with no internet.

Tools: calculator, unit converter, water treatment with unscented bleach, timer, notes and checklists, Morse code, and the NATO phonetic alphabet. Notes are saved in the browser on that computer.

Games: chess, checkers, Klondike solitaire, and minesweeper. Nestbox draws its own boards. Chess and checkers are two players on the same computer.

## USB drive

Use a 128 GB flash drive formatted as **exFAT**. A drive sold as 128 GB usually shows about 117 GB of usable space. The finished Nestbox stick currently uses about 15 GB. Nestbox lite stays at or under 10 GB.

Plugging the drive in does not start Nestbox. Open the drive and start it yourself.

### 1. Format the drive

On a Mac:

1. Plug in the drive.
2. Open **Disk Utility**.
3. Select the drive in the sidebar, then click **Erase**.
4. Name it `Nestbox`.
5. Set Format to **ExFAT**, then click **Erase**.

On Windows, right-click the drive in File Explorer, choose **Format**, and set the file system to **exFAT**.

Formatting erases the drive. Copy anything you still need off it first.

### 2. Build the launchers and gather the library

From this repo on a Mac:

```bash
make setup
make fetch-preparedness
make fetch-media
make dist
```

- `make setup` downloads kiwix-serve, a small Wikipedia sample for local testing, and maps for Oregon, Washington, Idaho, and California.
- `make fetch-preparedness` downloads the preparedness ZIM files, about 8 GB.
- `make fetch-media` downloads the public-domain films and music. Skip it if you do not want that shelf.
- `make dist` builds the Mac and Windows launchers and writes them to `dist-usb/NESTBOX`.

`make dist` writes the launchers only. The library stays in `content/` until you copy it.

### 3. Copy these files onto the drive

The usual path is:

```bash
make copy-drive VOLUME=/Volumes/Nestbox
```

That command copies `dist-usb/NESTBOX` to the root of the stick, then copies `content/` into `content/` on the stick. It skips the local Wikipedia sample `wikipedia_en_100*.zim` and unfinished `.partial` downloads. It writes only to an exFAT volume, and it refuses `/` and this repo.

To clone a finished stick onto another exFAT drive:

```bash
make copy-drive VOLUME=/Volumes/NEWDRIVE SOURCE=/Volumes/Nestbox
```

If you copy by hand, put these items at the **root** of the drive:

From `dist-usb/NESTBOX/`:

| Item | Why it is there |
| --- | --- |
| `Nestbox` | macOS launcher for Apple Silicon |
| `Nestbox-amd64` | macOS launcher for Intel Macs |
| `Nestbox.exe` | Windows launcher |
| `Start-Nestbox.command` | Double-click starter for macOS |
| `README.txt` | On-drive start and stop notes |
| `app/` | kiwix-serve for Mac and Windows |
| `config/` | `nestbox.json` |
| `licenses/` | License texts |

Then copy the library into `content/` on the drive:

| Copy this | Onto the drive as |
| --- | --- |
| `content/preparedness/` | `content/preparedness/` |
| `content/maps/oregon.pmtiles` | `content/maps/oregon.pmtiles` |
| `content/maps/washington.pmtiles` | `content/maps/washington.pmtiles` |
| `content/maps/idaho.pmtiles` | `content/maps/idaho.pmtiles` |
| `content/maps/california.pmtiles` | `content/maps/california.pmtiles` |
| `content/media/` | `content/media/` |
| The Wikipedia `.zim` you want on the stick | `content/wikipedia/` |

The finished Nestbox stick uses `content/wikipedia/wikipedia_en_selection_maxi.zim`. That file lives on the stick. It holds pictured articles on important knowledge, survival, and fun, plus 100 articles each on world history, US history, earth science, inventions, and literature. The repo keeps `wikipedia_en_100_2026-08.zim` for local testing, and `copy-drive` leaves that sample behind. For a blank stick, copy the selection ZIM from an existing Nestbox drive, or clone the whole stick with `SOURCE=`.

Leave the launchers at the top of the drive. A finished stick looks like this:

```
Nestbox
Nestbox-amd64
Nestbox.exe
Start-Nestbox.command
README.txt
app/services/kiwix/darwin-arm64/
app/services/kiwix/darwin-amd64/
app/services/kiwix/windows-amd64/
config/nestbox.json
licenses/
content/wikipedia/
content/preparedness/
content/maps/
content/media/
```

### 4. Run it

1. Plug the drive into a Mac or Windows computer.
2. Open the drive. The launchers are at the top.
3. Start Nestbox:
   - **macOS:** double-click `Start-Nestbox.command`
   - **Windows:** double-click `Nestbox.exe`
4. Wait for the browser to open [http://127.0.0.1:4780](http://127.0.0.1:4780). If it does not, open that address yourself.

The first launch may need approval:

- **Windows SmartScreen:** choose **More info**, then **Run anyway**.
- **macOS Gatekeeper:** right-click `Start-Nestbox.command` or `Nestbox`, choose **Open**, then **Open** again. If macOS still blocks it:

```bash
xattr -dr com.apple.quarantine /Volumes/Nestbox
```

Nestbox listens only on this computer. Use the page to open Reference, Preparedness, Media, Maps, Tools, and Games, or search across the books.

### 5. Stop and eject

1. Click **Shut down** in the page.
2. Wait until the page says the library has stopped.
3. Eject the drive.

You can also press Ctrl+C in the Nestbox window, then eject.

End-user start, stop, and troubleshooting notes are also in [`packaging/README.txt`](packaging/README.txt). That file is copied onto the drive as `README.txt`.

## Layout

```
cmd/nestbox/          Go entrypoint (embeds the built UI)
internal/             catalog, kiwix launcher, localhost server
web/                  React portal
content/              ZIM libraries, PMTiles, and public-domain media (not in git)
app/services/kiwix/   kiwix-serve binaries (fetched, not in git)
config/nestbox.json   bind, port, content root
scripts/              fetch kiwix, ZIMs, maps, preparedness
packaging/            USB assemble script and drive README
```

Port defaults to `4780`. Change it in `config/nestbox.json` if that port is already in use. Do not change `bind` away from `127.0.0.1`.

## Licenses

Wikipedia, Wikibooks, and Appropedia are CC BY-SA. See `licenses/` and `packaging/licenses/`.

Map data is © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Tiles by [Protomaps](https://protomaps.com/).

The Wikipedia reader uses kiwix-serve, which is GNU GPL v3. Nestbox launches it as a separate program; it is not compiled into Nestbox. The matching kiwix-serve source is listed in `packaging/licenses/kiwix-SOURCE.txt`.

Some films in the media shelf are marked public domain in the United States and may still be copyrighted in other countries.
