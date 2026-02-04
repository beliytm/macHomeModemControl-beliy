import { registry } from './core/registry';
import { ScannerModule } from './modules/scanner/module';
import { DevicesModule } from './modules/devices/module';
import { RouterModule, RouterConfig } from './modules/router/module';
import { log } from './utils/logger';
import { Device } from './shared/types';
import blessed from 'blessed';

/**
 * SIMPLE WiFi TUI - Easy Interface with Buttons
 */
class SimpleWifiTUI {
  private screen!: blessed.Widgets.Screen;
  private deviceTable!: blessed.Widgets.ListtableElement;
  private infoPanel!: blessed.Widgets.BoxElement;
  private buttonPanel!: blessed.Widgets.BoxElement;
  
  private devices: Device[] = [];
  private selectedIndex = 0;
  private routerEnabled = false;

  async start(): Promise<void> {
    // Initialize modules
    registry.register(new ScannerModule());
    registry.register(new DevicesModule());

    // Setup router with simple form
    await this.setupRouter();
    await registry.initAll();

    // Create simple UI
    this.createSimpleUI();
    this.setupButtons();
    this.startScanning();
  }

  private async setupRouter(): Promise<void> {
    const setupScreen = blessed.screen({
      smartCSR: true,
      title: 'WiFi Manager - Setup'
    });

    // Main container
    const container = blessed.box({
      parent: setupScreen,
      top: 'center',
      left: 'center',
      width: 70,
      height: 22,
      border: { type: 'line' },
      style: { 
        border: { fg: 'blue' },
        bg: 'black'
      }
    });

    // Title
    blessed.text({
      parent: container,
      top: 1,
      left: 'center',
      content: '{bold}{blue-fg}WiFi Manager Setup{/blue-fg}{/bold}',
      tags: true
    });

    // Enable checkbox
    const enableBox = blessed.checkbox({
      parent: container,
      top: 4,
      left: 3,
      content: 'Enable Router Control',
      checked: true,
      mouse: true,
      keys: true,
      style: {
        focus: { bg: 'blue' }
      }
    });

    // IP field
    blessed.text({
      parent: container,
      top: 7,
      left: 3,
      content: 'Router IP:'
    });
    
    const ipBox = blessed.textbox({
      parent: container,
      top: 7,
      left: 20,
      width: 40,
      height: 1,
      border: { type: 'line' },
      style: {
        border: { fg: 'gray' },
        focus: { border: { fg: 'yellow' } }
      },
      inputOnFocus: true,
      value: '192.168.1.1'
    });

    // Username
    blessed.text({
      parent: container,
      top: 10,
      left: 3,
      content: 'Username:'
    });
    
    const userBox = blessed.textbox({
      parent: container,
      top: 10,
      left: 20,
      width: 40,
      height: 1,
      border: { type: 'line' },
      style: {
        border: { fg: 'gray' },
        focus: { border: { fg: 'yellow' } }
      },
      inputOnFocus: true,
      value: 'admin'
    });

    // Password
    blessed.text({
      parent: container,
      top: 13,
      left: 3,
      content: 'Password:'
    });
    
    const passBox = blessed.textbox({
      parent: container,
      top: 13,
      left: 20,
      width: 40,
      height: 1,
      border: { type: 'line' },
      style: {
        border: { fg: 'gray' },
        focus: { border: { fg: 'yellow' } }
      },
      inputOnFocus: true,
      censor: true
    });

    // Buttons
    const startBtn = blessed.button({
      parent: container,
      top: 17,
      left: 5,
      width: 20,
      height: 3,
      content: '{center}{bold}START{/bold}{/center}',
      tags: true,
      border: { type: 'line' },
      style: {
        border: { fg: 'green' },
        focus: { bg: 'green', fg: 'white', bold: true }
      },
      mouse: true
    });

    const skipBtn = blessed.button({
      parent: container,
      top: 17,
      left: 35,
      width: 20,
      height: 3,
      content: '{center}{bold}SKIP{/bold}{/center}',
      tags: true,
      border: { type: 'line' },
      style: {
        border: { fg: 'yellow' },
        focus: { bg: 'yellow', fg: 'black', bold: true }
      },
      mouse: true
    });

    return new Promise((resolve) => {
      startBtn.on('press', async () => {
        if (enableBox.checked) {
          const config: RouterConfig = {
            ip: ipBox.getValue(),
            username: userBox.getValue(),
            password: passBox.getValue(),
            timeout: 5000,
            useHttps: false
          };
          
          const router = new RouterModule(config);
          registry.register(router);
          this.routerEnabled = true;
        }
        
        setupScreen.destroy();
        resolve();
      });

      skipBtn.on('press', () => {
        setupScreen.destroy();
        resolve();
      });

      setupScreen.key(['escape'], () => {
        setupScreen.destroy();
        resolve();
      });

      enableBox.focus();
      setupScreen.render();
    });
  }

  private createSimpleUI(): void {
    this.screen = blessed.screen({
      smartCSR: true,
      title: 'WiFi Manager',
      fullUnicode: true
    });

    // Title bar
    blessed.box({
      parent: this.screen,
      top: 0,
      left: 0,
      width: '100%',
      height: 3,
      content: '{center}{bold}{blue-fg}═══ WiFi Manager ═══{/blue-fg}{/bold}{/center}\n{center}Simple Device Control{/center}',
      tags: true,
      style: {
        bg: 'black',
        fg: 'white'
      }
    });

    // Device table
    this.deviceTable = blessed.listtable({
      parent: this.screen,
      top: 3,
      left: 0,
      width: '75%',
      height: '60%',
      border: { type: 'line' },
      align: 'left',
      pad: 1,
      keys: true,
      vi: true,
      mouse: true,
      style: {
        header: {
          fg: 'blue',
          bold: true
        },
        cell: {
          fg: 'white',
          selected: {
            bg: 'blue',
            fg: 'white'
          }
        },
        border: {
          fg: 'cyan'
        }
      },
      tags: true
    });

    // Info panel
    this.infoPanel = blessed.box({
      parent: this.screen,
      top: 3,
      left: '75%',
      width: '25%',
      height: '60%',
      border: { type: 'line' },
      label: ' Device Info ',
      padding: 1,
      content: 'Select device',
      style: {
        border: { fg: 'cyan' }
      },
      scrollable: true,
      tags: true
    });

    // Button panel
    this.buttonPanel = blessed.box({
      parent: this.screen,
      top: '63%',
      left: 0,
      width: '100%',
      height: '37%',
      border: { type: 'line' },
      label: ' Actions ',
      style: {
        border: { fg: 'green' }
      }
    });

    // Status bar
    blessed.box({
      parent: this.screen,
      bottom: 0,
      left: 0,
      width: '100%',
      height: 1,
      content: ' Q:Quit | ↑↓:Navigate | ENTER:Select | ESC:Menu',
      style: {
        bg: 'blue',
        fg: 'white'
      }
    });

    this.deviceTable.focus();
  }

  private setupButtons(): void {
    const btnWidth = 20;
    const btnHeight = 4;
    const gap = 2;
    let leftPos = 3;

    // SCAN button
    const scanBtn = this.createButton('SCAN', leftPos, btnHeight, 'green', async () => {
      await this.scanDevices();
    });
    leftPos += btnWidth + gap;

    // BLOCK button
    const blockBtn = this.createButton('BLOCK', leftPos, btnHeight, 'red', async () => {
      const device = this.getSelectedDevice();
      if (device) {
        await this.blockDevice(device);
      }
    });
    leftPos += btnWidth + gap;

    // UNBLOCK button
    const unblockBtn = this.createButton('UNBLOCK', leftPos, btnHeight, 'yellow', async () => {
      const device = this.getSelectedDevice();
      if (device) {
        await this.unblockDevice(device);
      }
    });
    leftPos += btnWidth + gap;

    if (this.routerEnabled) {
      // ROUTER button
      const routerBtn = this.createButton('ROUTER', leftPos, btnHeight, 'magenta', async () => {
        await this.openRouterControl();
      });
      leftPos += btnWidth + gap;

      // REBOOT button
      const rebootBtn = this.createButton('REBOOT', leftPos, btnHeight, 'red', async () => {
        await this.rebootRouter();
      });
    }

    // Setup table selection
    this.deviceTable.on('select', (item: any, index: number) => {
      this.selectedIndex = index - 1; // Skip header
      this.updateInfo();
    });

    // Keyboard shortcuts
    this.screen.key(['q', 'C-c'], () => {
      this.stop();
      process.exit(0);
    });

    this.screen.key(['escape'], () => {
      this.showMenu();
    });
  }

  private createButton(
    label: string,
    left: number,
    height: number,
    color: string,
    onPress: () => void
  ): blessed.Widgets.ButtonElement {
    const btn = blessed.button({
      parent: this.buttonPanel,
      top: 2,
      left: left,
      width: 20,
      height: height,
      content: `{center}{bold}${label}{/bold}{/center}`,
      tags: true,
      border: { type: 'line' },
      style: {
        border: { fg: color },
        focus: { 
          bg: color, 
          fg: color === 'yellow' ? 'black' : 'white',
          bold: true 
        }
      },
      mouse: true
    });

    btn.on('press', onPress);
    return btn;
  }

  private async scanDevices(): Promise<void> {
    const scanner = registry.get('ScannerModule') as ScannerModule;
    const devicesModule = registry.get('DevicesModule') as DevicesModule;

    if (scanner && devicesModule) {
      await scanner.execute();
      await devicesModule.execute();
      this.devices = devicesModule.getDevices();
      this.updateTable();
    }
  }

  private updateTable(): void {
    const data: string[][] = [
      ['Status', 'Name', 'IP', 'MAC', 'Vendor']
    ];

    this.devices.forEach(device => {
      const status = device.blocked ? '{red-fg}●{/red-fg}' : '{green-fg}●{/green-fg}';
      data.push([
        status,
        device.hostname || 'Unknown',
        device.ip,
        device.mac,
        (device.vendor || 'Unknown').substring(0, 20)
      ]);
    });

    this.deviceTable.setData(data);
    this.screen.render();
  }

  private updateInfo(): void {
    const device = this.getSelectedDevice();
    
    if (!device) {
      this.infoPanel.setContent('No device selected');
      this.screen.render();
      return;
    }

    const info = `
{bold}Device Information{/bold}
━━━━━━━━━━━━━━━━━━━━

{cyan-fg}Status:{/cyan-fg}
${device.blocked ? '{red-fg}BLOCKED{/red-fg}' : '{green-fg}ACTIVE{/green-fg}'}

{cyan-fg}Name:{/cyan-fg}
${device.hostname || 'Unknown'}

{cyan-fg}IP Address:{/cyan-fg}
${device.ip}

{cyan-fg}MAC Address:{/cyan-fg}
${device.mac}

{cyan-fg}Vendor:{/cyan-fg}
${device.vendor || 'Unknown'}

{cyan-fg}First Seen:{/cyan-fg}
${device.firstSeen?.toLocaleString() || 'N/A'}

{cyan-fg}Last Seen:{/cyan-fg}
${device.lastSeen?.toLocaleString() || 'N/A'}
    `.trim();

    this.infoPanel.setContent(info);
    this.screen.render();
  }

  private getSelectedDevice(): Device | null {
    if (this.selectedIndex < 0 || this.selectedIndex >= this.devices.length) {
      return null;
    }
    return this.devices[this.selectedIndex];
  }

  private async blockDevice(device: Device): Promise<void> {
    const devicesModule = registry.get('DevicesModule') as DevicesModule;
    if (devicesModule) {
      await devicesModule.blockDevice(device.id);
      await this.scanDevices();
      
      this.showNotification(`Blocked: ${device.hostname || device.ip}`, 'red');
    }
  }

  private async unblockDevice(device: Device): Promise<void> {
    const devicesModule = registry.get('DevicesModule') as DevicesModule;
    if (devicesModule) {
      await devicesModule.unblockDevice(device.id);
      await this.scanDevices();
      
      this.showNotification(`Unblocked: ${device.hostname || device.ip}`, 'green');
    }
  }

  private async rebootRouter(): Promise<void> {
    const msg = blessed.message({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: 50,
      height: 10,
      border: { type: 'line' },
      style: { border: { fg: 'red' } }
    });

    msg.ask('Reboot router?\n\nThis will disconnect all devices!', async (err: any, value: boolean) => {
      if (value) {
        const router = registry.get('RouterModule') as RouterModule;
        if (router) {
          try {
            await router.reboot();
            this.showNotification('Router rebooting...', 'yellow');
          } catch (error) {
            this.showNotification('Reboot failed!', 'red');
          }
        }
      }
    });
  }

  private async openRouterControl(): Promise<void> {
    const dialog = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '80%',
      height: '80%',
      border: { type: 'line' },
      label: ' Router Control ',
      style: { border: { fg: 'magenta' } },
      keys: true
    });

    blessed.text({
      parent: dialog,
      top: 1,
      left: 2,
      content: '{bold}Router Status:{/bold}',
      tags: true
    });

    const router = registry.get('RouterModule') as RouterModule;
    const stats = router?.getStats();
    
    const status = `
Connected: ${stats?.connected ? '{green-fg}YES{/green-fg}' : '{red-fg}NO{/red-fg}'}
WAN IP: ${stats?.wanIp || 'N/A'}
Uptime: ${stats?.uptime || 'N/A'}
Devices: ${stats?.connectedDevices || 'N/A'}
    `;

    blessed.box({
      parent: dialog,
      top: 3,
      left: 2,
      width: '96%',
      height: 8,
      content: status,
      tags: true,
      border: { type: 'line' },
      style: { border: { fg: 'gray' } }
    });

    const closeBtn = blessed.button({
      parent: dialog,
      bottom: 2,
      left: 'center',
      width: 20,
      height: 3,
      content: '{center}{bold}CLOSE{/bold}{/center}',
      tags: true,
      border: { type: 'line' },
      style: {
        border: { fg: 'yellow' },
        focus: { bg: 'yellow', fg: 'black' }
      },
      mouse: true
    });

    closeBtn.on('press', () => {
      dialog.destroy();
      this.screen.render();
    });

    dialog.key(['escape'], () => {
      dialog.destroy();
      this.screen.render();
    });

    dialog.show();
    closeBtn.focus();
    this.screen.render();
  }

  private showMenu(): void {
    const menu = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: 60,
      height: 16,
      border: { type: 'line' },
      label: ' Menu ',
      style: { 
        border: { fg: 'cyan' },
        bg: 'black'
      }
    });

    const options = [
      { label: 'Settings', color: 'blue', action: () => this.showSettings() },
      { label: 'Help', color: 'green', action: () => this.showHelp() },
      { label: 'About', color: 'yellow', action: () => this.showAbout() },
      { label: 'Close Menu', color: 'red', action: () => menu.destroy() }
    ];

    let top = 2;
    options.forEach(opt => {
      const btn = blessed.button({
        parent: menu,
        top: top,
        left: 5,
        width: 50,
        height: 3,
        content: `{center}${opt.label}{/center}`,
        tags: true,
        border: { type: 'line' },
        style: {
          border: { fg: opt.color },
          focus: { bg: opt.color, fg: 'white' }
        },
        mouse: true
      });

      btn.on('press', () => {
        menu.destroy();
        opt.action();
        this.screen.render();
      });

      top += 3;
    });

    menu.key(['escape'], () => {
      menu.destroy();
      this.screen.render();
    });

    menu.show();
    this.screen.render();
  }

  private showSettings(): void {
    // Settings dialog similar to initial setup
    this.showNotification('Settings coming soon...', 'blue');
  }

  private showHelp(): void {
    const help = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '70%',
      height: '70%',
      border: { type: 'line' },
      label: ' Help ',
      style: { border: { fg: 'green' } },
      content: `
{center}{bold}WiFi Manager - Help{/bold}{/center}

{cyan-fg}Keyboard Shortcuts:{/cyan-fg}
  Q          - Quit application
  ESC        - Open menu
  ↑/↓        - Navigate device list
  ENTER      - Select device
  TAB        - Switch focus

{cyan-fg}Buttons:{/cyan-fg}
  SCAN       - Scan for devices
  BLOCK      - Block selected device
  UNBLOCK    - Unblock selected device
  ROUTER     - View router status
  REBOOT     - Reboot router

{cyan-fg}Mouse:{/cyan-fg}
  Click on buttons to activate
  Click on devices to select
      `,
      tags: true,
      keys: true,
      scrollable: true
    });

    help.key(['escape', 'enter'], () => {
      help.destroy();
      this.screen.render();
    });

    help.show();
    help.focus();
    this.screen.render();
  }

  private showAbout(): void {
    const about = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: 50,
      height: 12,
      border: { type: 'line' },
      label: ' About ',
      style: { border: { fg: 'yellow' } },
      content: `
{center}{bold}WiFi Manager v1.0{/bold}{/center}

{center}Simple device control interface{/center}
{center}with router integration{/center}

{center}{cyan-fg}Press ENTER to close{/cyan-fg}{/center}
      `,
      tags: true,
      keys: true
    });

    about.key(['escape', 'enter'], () => {
      about.destroy();
      this.screen.render();
    });

    about.show();
    about.focus();
    this.screen.render();
  }

  private showNotification(message: string, color: string): void {
    const notif = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: 50,
      height: 7,
      border: { type: 'line' },
      style: { border: { fg: color } },
      content: `{center}\n${message}\n{/center}`,
      tags: true
    });

    setTimeout(() => {
      notif.destroy();
      this.screen.render();
    }, 2000);

    this.screen.render();
  }

  private startScanning(): void {
    // Initial scan
    this.scanDevices();

    // Auto-scan every 30 seconds
    setInterval(() => {
      this.scanDevices();
    }, 30000);
  }

  private stop(): void {
    registry.cleanupAll();
  }
}

// Start app
const app = new SimpleWifiTUI();
app.start().catch(error => {
  console.error('Failed to start:', error);
  process.exit(1);
});
