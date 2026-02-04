import blessed from 'blessed';
import { BaseModule, Module } from '../../core/base';
import { ModuleResult, Device, TUIState } from '../../shared/types';
import { log, getLogs } from '../../utils/logger';

export class TUIModule extends BaseModule implements Module {
  private screen!: blessed.Widgets.Screen;
  private deviceList!: blessed.Widgets.ListElement;
  private statusBox!: blessed.Widgets.BoxElement;
  private logBox!: blessed.Widgets.BoxElement;
  private helpBox!: blessed.Widgets.BoxElement;
  private state: TUIState;
  private devices: Device[] = [];
  private onBlockCallback?: (deviceId: string) => Promise<void>;
  private onUnblockCallback?: (deviceId: string) => Promise<void>;

  constructor() {
    super();
    this.state = {
      selectedDeviceIndex: 0,
      showLogs: false,
      showHelp: false,
      filterOnline: false
    };
  }

  getName(): string {
    return 'TUIModule';
  }

  getDependencies(): string[] {
    return ['ScannerModule'];
  }

  async init(): Promise<void> {
    this.createScreen();
    this.createDeviceList();
    this.createStatusBox();
    this.createLogBox();
    this.createHelpBox();
    this.setupKeyBindings();
  }

  async execute(): Promise<ModuleResult> {
    try {
      this.render();
      return { success: true };
    } catch (error) {
      log(error as Error, 'this.render()', {});
      return { success: false, error: (error as Error).message };
    }
  }

  private createScreen(): void {
    this.screen = blessed.screen({
      smartCSR: true,
      title: 'WiFi Device Monitor'
    });
  }

  private createDeviceList(): void {
    this.deviceList = blessed.list({
      parent: this.screen,
      label: ' Devices (↑/↓: select, b: block, u: unblock, f: filter) ',
      top: 0,
      left: 0,
      width: '60%',
      height: '70%',
      border: { type: 'line' },
      style: {
        selected: { bg: 'blue', fg: 'white' },
        border: { fg: 'cyan' }
      },
      keys: true,
      vi: true,
      mouse: true,
      scrollable: true,
      scrollbar: {
        ch: '█',
        style: { bg: 'blue' }
      }
    });

    // Track selection changes
    this.deviceList.on('select', (_item: any, index: number) => {
      this.state.selectedDeviceIndex = index;
    });
  }

  private createStatusBox(): void {
    this.statusBox = blessed.box({
      parent: this.screen,
      label: ' Status ',
      top: 0,
      left: '60%',
      width: '40%',
      height: '70%',
      border: { type: 'line' },
      style: { border: { fg: 'cyan' } },
      scrollable: true,
      content: 'Initializing...'
    });
  }

  private createLogBox(): void {
    this.logBox = blessed.box({
      parent: this.screen,
      label: ' Logs (l: toggle) ',
      top: '70%',
      left: 0,
      width: '100%',
      height: '30%',
      border: { type: 'line' },
      style: { border: { fg: 'yellow' } },
      scrollable: true,
      hidden: true,
      content: 'No logs'
    });
  }

  private createHelpBox(): void {
    this.helpBox = blessed.box({
      parent: this.screen,
      label: ' Help (h: toggle) ',
      top: 'center',
      left: 'center',
      width: '50%',
      height: '50%',
      border: { type: 'line' },
      style: { border: { fg: 'green' } },
      hidden: true,
      content: `
  Keyboard Shortcuts:
  
  Navigation:
    ↑/k      - Move up
    ↓/j      - Move down
    Enter    - Select device
  
  Actions:
    b        - Block selected device
    u        - Unblock selected device
    f        - Toggle online filter
    r        - Refresh scan
  
  Display:
    l        - Toggle logs
    h/?      - Toggle help
    q/Esc    - Quit
      `.trim()
    });
  }

  private setupKeyBindings(): void {
    this.screen.key(['q', 'C-c', 'escape'], () => {
      process.exit(0);
    });

    this.screen.key(['h', '?'], () => {
      this.state.showHelp = !this.state.showHelp;
      this.helpBox.toggle();
      this.screen.render();
    });

    this.screen.key(['l'], () => {
      this.state.showLogs = !this.state.showLogs;
      this.logBox.toggle();
      this.updateLogs();
      this.screen.render();
    });

    this.screen.key(['f'], () => {
      this.state.filterOnline = !this.state.filterOnline;
      this.updateDeviceList();
      this.screen.render();
    });

    this.screen.key(['b'], async () => {
      const selected = this.getSelectedDevice();
      if (selected && this.onBlockCallback) {
        try {
          await this.onBlockCallback(selected.id);
        } catch (error) {
          log(error as Error, 'await this.onBlockCallback()', { deviceId: selected.id });
        }
      }
    });

    this.screen.key(['u'], async () => {
      const selected = this.getSelectedDevice();
      if (selected && this.onUnblockCallback) {
        try {
          await this.onUnblockCallback(selected.id);
        } catch (error) {
          log(error as Error, 'await this.onUnblockCallback()', { deviceId: selected.id });
        }
      }
    });

    this.deviceList.key(['enter'], () => {
      const selected = this.getSelectedDevice();
      if (selected) {
        this.updateStatus(selected);
      }
    });
  }

  private getSelectedDevice(): Device | undefined {
    const filteredDevices = this.getFilteredDevices();
    return filteredDevices[this.state.selectedDeviceIndex];
  }

  private getFilteredDevices(): Device[] {
    if (this.state.filterOnline) {
      return this.devices.filter(d => d.isOnline);
    }
    return this.devices;
  }

  updateDevices(devices: Device[]): void {
    this.devices = devices;
    this.updateDeviceList();
    this.screen.render();
  }

  private updateDeviceList(): void {
    const filtered = this.getFilteredDevices();
    const items = filtered.map(d => {
      const status = d.isOnline ? '●' : '○';
      const blocked = d.isBlocked ? '[BLOCKED]' : '';
      return `${status} ${d.ip.padEnd(15)} ${d.mac.padEnd(17)} ${blocked}`;
    });

    this.deviceList.setItems(items);
    
    // Reset selection if out of bounds
    if (this.state.selectedDeviceIndex >= filtered.length) {
      this.state.selectedDeviceIndex = Math.max(0, filtered.length - 1);
      this.deviceList.select(this.state.selectedDeviceIndex);
    }
    
    const filterText = this.state.filterOnline ? ' [FILTER: ONLINE]' : '';
    this.deviceList.setLabel(` Devices (${filtered.length}/${this.devices.length})${filterText} `);
  }

  private updateStatus(device: Device): void {
    const uptime = Math.floor((Date.now() - device.firstSeen) / 1000);
    const lastSeen = Math.floor((Date.now() - device.lastSeen) / 1000);
    
    const content = `
Device Details:
  
  IP:        ${device.ip}
  MAC:       ${device.mac}
  Status:    ${device.isOnline ? 'Online' : 'Offline'}
  Blocked:   ${device.isBlocked ? 'Yes' : 'No'}
  First Seen: ${new Date(device.firstSeen).toLocaleString()}
  Last Seen:  ${lastSeen}s ago
  Uptime:    ${uptime}s
    `.trim();

    this.statusBox.setContent(content);
  }

  updateGlobalStatus(stats: { online: number; offline: number; blocked: number; total: number }): void {
    const content = `
Network Statistics:
  
  Total Devices:    ${stats.total}
  Online:           ${stats.online}
  Offline:          ${stats.offline}
  Blocked:          ${stats.blocked}
  
  Filter:           ${this.state.filterOnline ? 'Online Only' : 'All'}
  Last Update:      ${new Date().toLocaleTimeString()}
    `.trim();

    this.statusBox.setContent(content);
  }

  private updateLogs(): void {
    const logs = getLogs();
    const content = logs
      .slice(-20)
      .map(l => `[${l.level}] ${l.f}: ${l.e}`)
      .join('\n');
    
    this.logBox.setContent(content || 'No logs');
  }

  setBlockCallback(callback: (deviceId: string) => Promise<void>): void {
    this.onBlockCallback = callback;
  }

  setUnblockCallback(callback: (deviceId: string) => Promise<void>): void {
    this.onUnblockCallback = callback;
  }

  render(): void {
    this.screen.render();
  }

  cleanup(): void {
    if (this.screen) {
      this.screen.destroy();
    }
    super.cleanup();
  }
}
