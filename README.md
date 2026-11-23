# Nestbox

Plug in. Open. Know.

An offline library that runs on this computer from a USB drive or a local checkout. No install, no account, no subscription, and no internet after the content is on disk.

Nestbox is a localhost Go server with a React portal. It launches [kiwix-serve](https://kiwix.org/) for Wikipedia and other ZIM libraries, and MapLibre for offline maps.

It listens only on `127.0.0.1`. Nothing is shared with the rest of the network.

## Run from source

You need Go 1.22+, Node.js, and curl.

```bash
make setup
make run
```

The browser should open [http://127.0.0.1:4780](http://127.0.0.1:4780). If it does not, open that address yourself.

`make setup` downloads kiwix-serve, a small English Wikipedia sample, Oregon maps, and builds Nestbox. It does **not** download the preparedness libraries (about 8 GB). Fetch those separately when you want them:

```bash
make fetch-preparedness
```

Then start Nestbox again so the new ZIM files show up.

### Make targets

| Target | What it does |
| --- | --- |
| `make setup` | kiwix-serve, Wikipedia sample, Oregon map, Nestbox binary |
| `make run` | Build the UI and start Nestbox |
| `make test` | Go tests |
| `make fetch-preparedness` | Medicine, Wikibooks, Appropedia, and the small survival packs |
| `make dist` | USB payload in `dist-usb/NESTBOX` |

Oregon maps need the [pmtiles CLI](https://github.com/protomaps/go-pmtiles/releases). `fetch-maps` looks for it at `$HOME/sdk/pmtiles/pmtiles`, or set `PMTILES_BIN`.

Set `FETCH_SIMPLE_ENGLISH=1` when running `scripts/fetch-zim.sh` if you also want Simple English Wikipedia.

## Content

Drop files in these folders and restart Nestbox.

| Folder | Format | What belongs here |
| --- | --- | --- |
| `content/wikipedia/` | `.zim` | Wikipedia snapshots from [Kiwix](https://download.kiwix.org/zim/wikipedia/) |
| `content/preparedness/` | `.zim` | Wikipedia Medicine, Wikibooks, Appropedia, water / food / disaster packs |
| `content/maps/` | `.pmtiles` | Offline map regions. Oregon ships as `oregon.pmtiles` |

Search in the portal hits every ZIM at once. Opening a card still uses the kiwix reader; maps open in the built-in MapLibre view.

## USB drive

Build a copy you can copy onto a stick:

```bash
make dist
```

Copy `dist-usb/NESTBOX` onto an external SSD formatted as **exFAT**. FAT32 cannot hold Wikipedia files larger than 4 GB. A 1 TB or 2 TB drive is the right size for a full library.

On the drive:

- **Windows:** double-click `Nestbox.exe`
- **macOS:** double-click `Start-Nestbox.command`, or run `Nestbox` directly

The first launch may need SmartScreen or Gatekeeper approval. End-user steps, stop instructions, and troubleshooting are in [`packaging/README.txt`](packaging/README.txt). That file is copied onto the drive as `README.txt`.

Click **Shut Down Nestbox** in the page, wait until it says the library has stopped, then eject the drive.

## Layout

```
cmd/nestbox/          Go entrypoint (embeds the built UI)
internal/             catalog, kiwix launcher, localhost server
web/                  React portal
content/              ZIM libraries and PMTiles (not in git)
app/services/kiwix/   kiwix-serve binaries (fetched, not in git)
config/nestbox.json   bind, port, content root
scripts/              fetch kiwix, ZIMs, maps, preparedness
packaging/            USB assemble script and drive README
```

Port defaults to `4780`. Change it in `config/nestbox.json` if that port is already in use. Do not change `bind` away from `127.0.0.1`.

## Licenses

Wikipedia, Wikibooks, and Appropedia are CC BY-SA. See `licenses/` and `packaging/licenses/`.

Map data is © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Tiles by [Protomaps](https://protomaps.com/).

The Wikipedia reader uses kiwix-serve, which is GNU GPL v3. Nestbox launches it as a separate program; it is not compiled into Nestbox.
