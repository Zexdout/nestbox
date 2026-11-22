NESTBOX
Plug in. Open. Know.

An offline library that runs from this drive. No install. No account.
No subscription. No internet.

--------------------------------------------------
START
--------------------------------------------------

1. Plug this drive into a Windows or Mac computer.
2. Open the NESTBOX folder.

Windows
  Double-click Nestbox.exe
  The first time, Windows may show SmartScreen. Choose
  More info, then Run anyway.

macOS
  Double-click Start-Nestbox.command
  Or run the Nestbox file directly.
  The first time, macOS Gatekeeper may block it.
  Right-click the file, choose Open, then Open again.
  If Terminal still refuses, run:
    xattr -dr com.apple.quarantine /Volumes/NESTBOX

3. Your browser should open to http://127.0.0.1:4780
   If it does not, type that address yourself.

Nestbox listens only on this computer. It is not shared
with the rest of the network.

--------------------------------------------------
STOP
--------------------------------------------------

Click Shut Down Nestbox in the page, wait until it says
the library has stopped, then eject the drive.

You can also press Ctrl+C in the Nestbox window.

--------------------------------------------------
DRIVE FORMAT
--------------------------------------------------

Use an external SSD formatted as exFAT. FAT32 cannot
hold Wikipedia files larger than 4 GB. A 1 TB or 2 TB
SSD is the right size for a full library.

--------------------------------------------------
CONTENT
--------------------------------------------------

Wikipedia snapshots live in:

  content/wikipedia/

They are ZIM files from the Kiwix project. Add more .zim
files there, then start Nestbox again.

Preparedness libraries live in:

  content/preparedness/

Wikipedia Medicine, Wikibooks (including the cookbook),
Appropedia, and the water / food / disaster packs go here.
Add more .zim files, then start Nestbox again.

Offline maps live in:

  content/maps/

They are PMTiles files built from OpenStreetMap. Oregon
ships as oregon.pmtiles. Add more regions as .pmtiles
files, then start Nestbox again.

--------------------------------------------------
LICENSES
--------------------------------------------------

Wikipedia, Wikibooks, and Appropedia are available under
the Creative Commons Attribution-ShareAlike license. See
licenses/.

Map data is © OpenStreetMap contributors, ODbL. See licenses/.

The Wikipedia reader uses kiwix-serve, which is GNU GPL v3.
Nestbox launches it as a separate program; it is not compiled
into Nestbox.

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

Port already in use
  Edit config/nestbox.json and change "port", then restart.
  Do not change "bind" away from 127.0.0.1.
