#WIFI-TUI v1.0

##OVERVIEW
system=WiFi device monitoring with Terminal User Interface (TUI)
interface=ncurses-like (blessed library)
arch=modular (follows GPT-MODULAR v3.6)
logging=GPT-LOGGER v3.0 format
platform=Linux/MacOS

##FEATURES
- real-time TUI with keyboard navigation
- device list with visual status indicators
- device details panel
- log viewer (toggle with 'l')
- help screen (toggle with 'h')
- filter online/offline devices
- block/unblock devices with hotkeys
- auto-refresh every 5 seconds

##UI-LAYOUT
```
┌─ Devices ────────────────┬─ Status ─────────┐
│ ● 192.168.1.100  aa:bb.. │ Network Stats:   │
│ ○ 192.168.1.101  11:22.. │ Total: 5         │
│ ● 192.168.1.102  99:88.. │ Online: 3        │
│                          │ Blocked: 1       │
├──────────────────────────┴──────────────────┤
│ Logs (toggle with 'l')                      │
│ [info] scanner.ts:45: Scan complete         │
└─────────────────────────────────────────────┘
```

##KEYBOARD-SHORTCUTS
navigation:
  ↑/k      = move up
  ↓/j      = move down
  Enter    = show device details

actions:
  b        = block selected device
  u        = unblock selected device
  f        = toggle online filter
  r        = refresh scan

display:
  l        = toggle logs
  h/?      = toggle help
  q/Esc    = quit

##INSTALLATION
```bash
cd wifi-tui
npm install
npm run build
```

##USAGE
```bash
# Run with sudo for blocking functionality
sudo npm run dev

# Or build and run
npm run build
sudo node dist/main.js
```

##CONFIGURATION
edit src/shared/config/index.ts or set env vars:
- SCAN_INTERVAL_MS=5000 (scan every 5s)
- TUI_REFRESH_MS=1000 (refresh UI every 1s)
- SUBNET=192.168.1.0/24
- ROUTER_IP=192.168.1.1

##MODULES

###ScannerModule
purpose=discover devices via ARP
interval=5s
output=Device[] with status

###DevicesModule
purpose=block/unblock via iptables
requires=sudo
dependencies=ScannerModule

###TUIModule
purpose=render ncurses interface
library=blessed
dependencies=ScannerModule
refresh=1s

##VISUAL-INDICATORS
● = online device
○ = offline device
[BLOCKED] = blocked device
[FILTER: ONLINE] = filter active

##COLORS
cyan=borders
blue=selection
yellow=logs
green=help

##ARCHITECTURE
```
src/
├── core/
│   ├── base.ts          (Module interface)
│   └── registry.ts      (lifecycle manager)
├── modules/
│   ├── scanner/         (ARP scanning)
│   ├── devices/         (iptables blocking)
│   └── tui/             (blessed interface)
├── shared/
│   ├── config/          (settings)
│   └── types/           (interfaces)
└── utils/
    └── logger.ts        (GPT-LOGGER)
```

##TROUBLESHOOTING

###No devices shown
solution=check if arp command works
verify=run: arp -a
alternative=run: ip neigh show

###Permission denied (blocking)
solution=run with sudo
command=sudo npm run dev

###Screen not rendering
solution=ensure terminal supports colors
verify=echo $TERM
required=xterm-256color or similar

###TUI garbled/broken
solution=resize terminal window
action=press Ctrl+L to redraw
minimum=80x24 terminal size

##DEVELOPMENT

###Add new TUI panel
1. create blessed widget in TUIModule
2. add to createScreen() or similar method
3. implement toggle/update logic
4. add keyboard shortcut

###Modify refresh rate
edit CONFIG.TUI_REFRESH_MS in src/shared/config/index.ts

###Change layout
edit createDeviceList(), createStatusBox() positions/sizes

##LOGS
format={f:"file:line", e:"error", c:"code", ctx:"vars"}
view=press 'l' in TUI
export=getLogs() from logger

##REQUIREMENTS
node=v16+
os=Linux/MacOS
terminal=xterm-256color compatible
sudo=for blocking functionality

##LICENSE
MIT
