NESTBOX
Plug in. Open. Know.

An offline library that runs from this drive. No install. No account.
No subscription. No internet.

--------------------------------------------------
START
--------------------------------------------------

1. Plug this drive into a Windows or Mac computer.
2. Open the drive. The launchers are at the top, not in a subfolder.
   Plugging the drive in does not start Nestbox.

Windows
  Double-click Nestbox.exe
  The first time, Windows may show SmartScreen. Choose
  More info, then Run anyway.

macOS
  Double-click Start-Nestbox.command
  The first time, macOS Gatekeeper may block it.
  Right-click the Nestbox file, choose Open, then Open again.
  If Terminal still refuses, run:
    xattr -dr com.apple.quarantine /Volumes/Nestbox

3. Your browser should open to http://127.0.0.1:4780
   If it does not, type that address yourself.

Nestbox listens only on this computer. It is not shared
with the rest of the network.

The page includes Tools and Games. Tools are a calculator,
unit converter, water treatment, timer, notes, Morse code,
and the phonetic alphabet. Games are chess, checkers,
solitaire, and minesweeper. Notes stay in the browser on
that computer.

--------------------------------------------------
STOP
--------------------------------------------------

Click Shut down in the page, wait until it says
the library has stopped, then eject the drive.

You can also press Ctrl+C in the Nestbox window.

--------------------------------------------------
DRIVE FORMAT
--------------------------------------------------

Use a drive formatted as exFAT. This library fits on a
128 GB drive. A drive sold as 128 GB usually shows about
117 GB of usable space. Nestbox lite stays at or under
10 GB.

--------------------------------------------------
CONTENT
--------------------------------------------------

Wikipedia lives in:

  content/wikipedia/

This drive carries wikipedia_en_selection_maxi.zim, a
pictured selection of important knowledge, survival, and
fun, plus 100 articles each on world history, US history,
earth science, inventions, and literature. Add more .zim
files there, then start Nestbox again.

Preparedness libraries live in:

  content/preparedness/

Wikipedia Medicine, Wikibooks (including the cookbook),
Appropedia, and the water / food / disaster packs go here.
Add more .zim files, then start Nestbox again.

Offline maps live in:

  content/maps/

They are PMTiles files built from OpenStreetMap.
Oregon, Washington, Idaho, and California ship as
oregon.pmtiles, washington.pmtiles, idaho.pmtiles,
and california.pmtiles. Add more regions as .pmtiles
files, then start Nestbox again.

Public-domain media lives in:

  content/media/literature/     Project Gutenberg books (.zim or .pdf)
  content/media/music/          recordings
  content/media/movies/         films
  content/media/television/     television
  content/media/sheet-music/    scores (.pdf)

A Nestbox lite drive stays at or under 10 GB. It keeps the
four state maps, Wikipedia Medicine, Appropedia, the small
survival packs, the 100-article Wikipedia sample, and 100
public-domain PDF books. Lite does not include full Wikibooks,
the large Wikipedia selection, music, films, television, or
sheet music.

Literature is from Project Gutenberg. Recordings are from
Musopen. Sheet music is from the Mutopia Project. Films
and television are public-domain copies from the Internet
Archive. Some of those films are still copyrighted outside
the United States. Add more files in those folders, then
start Nestbox again.

--------------------------------------------------
LICENSES
--------------------------------------------------

Wikipedia, Wikibooks, and Appropedia are available under
the Creative Commons Attribution-ShareAlike license. See
licenses/.

Map data is © OpenStreetMap contributors, ODbL. See licenses/.

The Wikipedia reader uses kiwix-serve, which is GNU GPL v3.
Nestbox launches it as a separate program; it is not compiled
into Nestbox. The matching kiwix-serve source is listed in
licenses/kiwix-SOURCE.txt.

Some films on this drive are marked public domain in the
United States and may still be copyrighted in other countries.

--------------------------------------------------
TROUBLESHOOTING
--------------------------------------------------

Nothing happens
  Approve the app in SmartScreen or Gatekeeper, then launch
  it again.

Browser does not open
  Open http://127.0.0.1:4780 yourself.

Empty library
  Put .zim files in content/wikipedia or
  content/preparedness and restart.

Empty public-domain shelf
  Put files in content/media and restart. Literature uses
  .zim files. Music uses audio files. Films and television
  use video files. Sheet music uses PDF scores.

Port already in use
  Edit config/nestbox.json and change "port", then restart.
  Do not change "bind" away from 127.0.0.1.
