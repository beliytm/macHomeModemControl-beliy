#TUI-SCREENSHOT

##MAIN-SCREEN
```
┌─ Devices (5/5) ────────────────────────────────────┬─ Status ───────────────────┐
│ ● 192.168.1.100     aa:bb:cc:dd:ee:ff              │ Network Statistics:        │
│ ● 192.168.1.101     11:22:33:44:55:66              │                            │
│ ○ 192.168.1.102     99:88:77:66:55:44              │ Total Devices:    5        │
│ ● 192.168.1.103     00:11:22:33:44:55 [BLOCKED]    │ Online:           3        │
│ ○ 192.168.1.104     ff:ee:dd:cc:bb:aa              │ Offline:          2        │
│                                                     │ Blocked:          1        │
│                                                     │                            │
│                                                     │ Filter:           All      │
│                                                     │ Last Update:      10:42:35 │
│                                                     │                            │
│                                                     │                            │
│   ↑/↓: select  b: block  u: unblock  f: filter    │                            │
│   l: logs      h: help    q: quit                  │                            │
│                                                     │                            │
└─────────────────────────────────────────────────────┴────────────────────────────┘
```

##DEVICE-DETAILS
```
┌─ Devices (5/5) ────────────────────────────────────┬─ Status ───────────────────┐
│ ● 192.168.1.100     aa:bb:cc:dd:ee:ff         <--- │ Device Details:            │
│ ● 192.168.1.101     11:22:33:44:55:66              │                            │
│ ○ 192.168.1.102     99:88:77:66:55:44              │ IP:        192.168.1.100   │
│ ● 192.168.1.103     00:11:22:33:44:55 [BLOCKED]    │ MAC:       aa:bb:cc:dd:ee  │
│ ○ 192.168.1.104     ff:ee:dd:cc:bb:aa              │ Status:    Online          │
│                                                     │ Blocked:   No              │
│                                                     │ First Seen: 10:30:45       │
│                                                     │ Last Seen:  2s ago         │
│                                                     │ Uptime:    720s            │
│                                                     │                            │
│                                                     │                            │
│                                                     │                            │
│                                                     │                            │
│                                                     │                            │
└─────────────────────────────────────────────────────┴────────────────────────────┘
```

##WITH-LOGS
```
┌─ Devices (5/5) ────────────────────────────────────┬─ Status ───────────────────┐
│ ● 192.168.1.100     aa:bb:cc:dd:ee:ff              │ Network Statistics:        │
│ ● 192.168.1.101     11:22:33:44:55:66              │                            │
│ ○ 192.168.1.102     99:88:77:66:55:44              │ Total Devices:    5        │
│ ● 192.168.1.103     00:11:22:33:44:55 [BLOCKED]    │ Online:           3        │
│ ○ 192.168.1.104     ff:ee:dd:cc:bb:aa              │ Offline:          2        │
│                                                     │ Blocked:          1        │
│                                                     │                            │
├─ Logs (l: toggle) ─────────────────────────────────┴────────────────────────────┤
│ [info] scanner.ts:45: Scan complete - 5 devices found                           │
│ [info] module.ts:23: DevicesModule initialized                                  │
│ [warn] tui.ts:67: Device selection changed                                      │
│ [info] scanner.ts:45: Scan complete - 5 devices found                           │
│ [info] module.ts:89: Device blocked: aa:bb:cc:dd:ee:ff                          │
│                                                                                  │
└──────────────────────────────────────────────────────────────────────────────────┘
```

##FILTER-ACTIVE
```
┌─ Devices (3/5) [FILTER: ONLINE] ───────────────────┬─ Status ───────────────────┐
│ ● 192.168.1.100     aa:bb:cc:dd:ee:ff              │ Network Statistics:        │
│ ● 192.168.1.101     11:22:33:44:55:66              │                            │
│ ● 192.168.1.103     00:11:22:33:44:55 [BLOCKED]    │ Total Devices:    5        │
│                                                     │ Online:           3        │
│                                                     │ Offline:          2        │
│                                                     │ Blocked:          1        │
│                                                     │                            │
│                                                     │ Filter:           Online   │
│   (offline devices hidden - press 'f' to show all) │ Last Update:      10:42:40 │
│                                                     │                            │
│                                                     │                            │
│                                                     │                            │
│                                                     │                            │
│                                                     │                            │
└─────────────────────────────────────────────────────┴────────────────────────────┘
```

##HELP-SCREEN
```
┌─ Devices (5/5) ────────────────────────────────────┬─ Status ───────────────────┐
│ ● 192.168.1.100     aa:bb:cc:dd:ee:ff              │ Network Statistics:        │
│ ● 192.168.1.101     11:22:33:44:55:66              │                            │
│      ┌─ Help (h: toggle) ───────────────┐          │ Total Devices:    5        │
│ ● 19 │                                  │ :44:55:66│ Offline:          2        │
│ ○ 19 │ Keyboard Shortcuts:              │          │ Blocked:          1        │
│      │                                  │          │                            │
│      │ Navigation:                      │          │ Filter:           All      │
│      │   ↑/k      - Move up             │          │ Last Update:      10:42:35 │
│      │   ↓/j      - Move down           │          │                            │
│      │   Enter    - Select device       │          │                            │
│      │                                  │          │                            │
│      │ Actions:                         │          │                            │
│      │   b        - Block device        │────────────────────────────────────────┤
│      │   u        - Unblock device      │                                       │
│      │   f        - Toggle filter       │                                       │
│      │   r        - Refresh             │                                       │
│      │                                  │                                       │
│      │ Display:                         │                                       │
│      │   l        - Toggle logs         │                                       │
│      │   h/?      - Toggle help         │                                       │
│      │   q/Esc    - Quit                │                                       │
│      │                                  │                                       │
│      └──────────────────────────────────┘                                       │
└──────────────────────────────────────────────────────────────────────────────────┘
```

##COLOR-SCHEME (in actual terminal)
- Blue background: selected device row
- Cyan borders: all panels
- Yellow border: logs panel
- Green border: help panel
- White text: default
- Gray text: offline indicators
