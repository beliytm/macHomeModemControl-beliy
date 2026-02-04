#TUI-ARCHITECTURE v1.0

##MODULES

###TUIModule
name=TUIModule
purpose=render terminal interface with blessed
dependencies=["ScannerModule"]
library=blessed (ncurses-like for Node.js)

interface:
- getName(): "TUIModule"
- init(): create screen, panels, key bindings
- execute(): render UI
- cleanup(): destroy screen
- getDependencies(): ["ScannerModule"]

methods:
- createScreen(): initialize blessed screen
- createDeviceList(): main device list panel
- createStatusBox(): status/details panel
- createLogBox(): log viewer panel
- createHelpBox(): help screen
- setupKeyBindings(): keyboard shortcuts
- updateDevices(Device[]): refresh device list
- updateGlobalStatus(stats): update status panel
- render(): redraw screen
- setBlockCallback(fn): attach block handler
- setUnblockCallback(fn): attach unblock handler

state:
- screen: blessed.Screen
- deviceList: blessed.List
- statusBox: blessed.Box
- logBox: blessed.Box
- helpBox: blessed.Box
- state: TUIState {selectedIndex, showLogs, showHelp, filterOnline}
- devices: Device[]

panels:
- deviceList: 60% width, 70% height, top-left
- statusBox: 40% width, 70% height, top-right
- logBox: 100% width, 30% height, bottom (hidden by default)
- helpBox: 50% width, 50% height, center (hidden by default)

key-bindings:
- q/Esc/Ctrl+C: exit
- ↑/k: move up
- ↓/j: move down
- Enter: show details
- b: block device
- u: unblock device
- f: toggle filter
- l: toggle logs
- h/?: toggle help

##UI-FLOW

###Startup
1. createScreen() -> blessed.screen
2. createDeviceList() -> add to screen
3. createStatusBox() -> add to screen
4. createLogBox() -> hidden
5. createHelpBox() -> hidden
6. setupKeyBindings() -> attach handlers
7. render() -> initial draw

###Main loop (1s interval)
1. get devices from ScannerModule
2. get blocked list from DevicesModule
3. merge isBlocked status
4. updateDevices() -> refresh list
5. calculateStats() -> count online/offline/blocked
6. updateGlobalStatus() -> update status panel
7. render() -> redraw

###User interaction
1. key pressed
2. handler called
3. action executed (block/unblock/toggle)
4. updateUI() triggered
5. render() called

###Block device
1. user presses 'b'
2. getSelectedDevice() -> current selection
3. onBlockCallback(deviceId) -> call app.blockDevice()
4. DevicesModule.blockDevice() -> iptables command
5. updateUI() -> refresh display

##BLESSED-WIDGETS

###Screen
type=blessed.screen
options: smartCSR=true, title="WiFi Device Monitor"
purpose=root container for all widgets

###List (deviceList)
type=blessed.list
features: scrollable, mouse, vi-keys, scrollbar
style: selected bg=blue, border fg=cyan
format: "● 192.168.1.100  aa:bb:cc:dd:ee:ff [BLOCKED]"

###Box (statusBox, logBox, helpBox)
type=blessed.box
features: scrollable
style: border fg=cyan/yellow/green
content: dynamic text updates

##STATE-MANAGEMENT

###TUIState
selectedDeviceIndex: number (list position)
showLogs: boolean (logBox visible)
showHelp: boolean (helpBox visible)
filterOnline: boolean (show only online devices)

###Device filtering
if filterOnline=true:
  display only devices where isOnline=true
else:
  display all devices

label updates with: "Devices (filtered/total)"

##RENDERING-CYCLE

###Initial render
1. setItems([]) empty list
2. setContent('Initializing...') in status
3. screen.render()

###Update render
1. getFilteredDevices() -> apply filter
2. map to display strings with status icons
3. setItems(displayStrings)
4. setLabel with count
5. screen.render()

###Selective render
- only changed panels update
- screen.render() redraws changed areas
- blessed handles diff/patch automatically

##CALLBACKS

###Block callback
type: (deviceId: string) => Promise<void>
set by: app.start() -> tui.setBlockCallback()
called when: user presses 'b'
action: app.blockDevice(deviceId)

###Unblock callback
type: (deviceId: string) => Promise<void>
set by: app.start() -> tui.setUnblockCallback()
called when: user presses 'u'
action: app.unblockDevice(deviceId)

##ERROR-HANDLING

###Key handler errors
pattern: try-catch around callback
log: log(error, 'await callback()', {deviceId})
continue: don't crash TUI

###Render errors
pattern: try-catch in execute()
log: log(error, 'this.render()', {})
return: {success: false, error}

###Cleanup errors
pattern: try-catch in cleanup()
ensure: screen.destroy() called
log: errors but continue

##PERFORMANCE

###Refresh rate
scan=5s (CONFIG.SCAN_INTERVAL_MS)
ui=1s (CONFIG.TUI_REFRESH_MS)
ratio=5:1 (scan less often than render)

###Device count
typical=10-50 devices
max=500 (blessed can handle)
scrollbar=auto-enabled

###Memory
blessed=lightweight (~10MB)
devices=O(n) linear
logs=capped at 100 entries

##VISUAL-DESIGN

###Borders
style=line (classic box drawing)
color=cyan (default)
labels=include counts and shortcuts

###Selection
background=blue
foreground=white
visibility=high contrast

###Status icons
● = online (filled circle)
○ = offline (empty circle)
[BLOCKED] = text tag

###Color scheme
cyan=panels/borders
blue=selection
yellow=logs panel
green=help panel
white=text

##ACCESSIBILITY

###Keyboard-only
all functions accessible via keys
no mouse required (but supported)
vi-style navigation (hjkl)

###Visual indicators
clear status icons
color + text (not color-only)
labels with shortcuts

###Error feedback
logs panel for errors
status updates on actions
help screen always available

##TESTING

###Manual
1. start app
2. verify all panels visible
3. test all key bindings
4. check device updates
5. verify filtering
6. test blocking/unblocking

###Automated
- mock blessed screen
- test updateDevices()
- verify filtering logic
- test callback execution

##EXTENSION-POINTS

###Add new panel
1. create blessed widget in init()
2. add to screen
3. implement update method
4. call from updateUI()

###Add new hotkey
1. screen.key(['x'], handler)
2. implement handler logic
3. update help text

###Change layout
modify: top, left, width, height in createX() methods
ensure: percentages sum to 100%
test: different terminal sizes
