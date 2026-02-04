import { registry } from './core/registry';
import { ScannerModule } from './modules/scanner/module';
import { DevicesModule } from './modules/devices/module';
import { RouterModule, RouterConfig } from './modules/router/module';
import { arpSpoofer } from './modules/arpspoof/module';
import { log, info, warn } from './utils/logger';
import { CONFIG } from './shared/config';
import { Device } from './shared/types';
import blessed from 'blessed';
import { getLogs } from './utils/logger';
import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * Unified WiFi TUI with integrated Router Management
 * Single interface for both WiFi scanning and router control
 */
class UnifiedWifiTUI {
  private screen!: blessed.Widgets.Screen;
  private deviceList!: blessed.Widgets.ListElement;
  private statusBox!: blessed.Widgets.BoxElement;
  private routerBox!: blessed.Widgets.BoxElement;
  private logBox!: blessed.Widgets.BoxElement;
  private helpBox!: blessed.Widgets.BoxElement;
  
  private isRunning = false;
  private scanInterval?: NodeJS.Timeout;
  private updateInterval?: NodeJS.Timeout;
  
  private devices: Device[] = [];
  private selectedDeviceIndex = 0;
  private showLogs = false;
  private showHelp = false;
  private currentView: 'devices' | 'router' = 'devices';
  
  private routerEnabled = false;
  private routerExplorerMode = false;

  async start(): Promise<void> {
    try {
      // Initialize modules
      registry.register(new ScannerModule());
      registry.register(new DevicesModule());

      // Ask user if they want to enable router integration
      await this.promptRouterSetup();

      await registry.initAll();

      // Create UI
      this.createUI();
      this.setupKeyBindings();

      this.isRunning = true;
      this.startScanning();
      this.startUIUpdate();

      await this.performInitialScan();

    } catch (error) {
      log(error as Error, 'UnifiedWifiTUI.start', {});
      throw error;
    }
  }

  /**
   * Validate IP address format
   */
  private validateIP(ip: string): boolean {
    const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (!ipRegex.test(ip)) return false;
    
    const parts = ip.split('.');
    return parts.every(part => {
      const num = parseInt(part, 10);
      return num >= 0 && num <= 255;
    });
  }

  /**
   * Validate router configuration
   */
  private validateRouterConfig(config: RouterConfig): { valid: boolean; error?: string } {
    // Check IP address
    if (!config.ip || config.ip.trim() === '') {
      return { valid: false, error: 'Router IP address is required' };
    }
    
    if (!this.validateIP(config.ip.trim())) {
      return { valid: false, error: 'Invalid IP address format (e.g., 192.168.1.1)' };
    }
    
    // Check username
    if (!config.username || config.username.trim() === '') {
      return { valid: false, error: 'Username is required' };
    }
    
    // Check password
    if (!config.password || config.password.trim() === '') {
      return { valid: false, error: 'Password is required' };
    }
    
    return { valid: true };
  }

  private async promptRouterSetup(): Promise<void> {
    // Создаем временный экран для настройки
    const setupScreen = blessed.screen({
      smartCSR: true,
      title: 'WiFi TUI - Router Setup (Required)'
    });

    // Главный бокс (верхняя часть - форма)
    const mainBox = blessed.box({
      parent: setupScreen,
      top: 0,
      left: 'center',
      width: '90%',
      height: '65%',
      border: { type: 'line' },
      style: { border: { fg: 'cyan' } },
      label: ' Router Configuration (Required) '
    });

    // Панель логов (нижняя часть)
    const setupLogBox = blessed.box({
      parent: setupScreen,
      bottom: 0,
      left: 'center',
      width: '90%',
      height: '35%',
      border: { type: 'line' },
      style: { 
        border: { fg: 'yellow' },
        fg: 'white',
        bg: 'black'
      },
      label: ' System Logs (Ctrl+L: Copy | Ctrl+E: Export) ',
      tags: true,
      scrollable: true,
      alwaysScroll: true,
      scrollbar: {
        ch: '█',
        style: { bg: 'yellow' }
      },
      content: '{gray-fg}Logs will appear here...{/gray-fg}'
    });

    // Функция обновления логов на setup экране
    const updateSetupLogs = () => {
      const logs = getLogs();
      const content = logs
        .slice(-10)
        .map(l => {
          const level = l.level === 'error' ? '{red-fg}ERROR{/red-fg}' : 
                       l.level === 'warn' ? '{yellow-fg}WARN{/yellow-fg}' : 
                       '{green-fg}INFO{/green-fg}';
          const time = l.timestamp ? new Date(l.timestamp).toLocaleTimeString() : '';
          return `${level} ${time} ${l.f}: ${l.e}`;
        })
        .join('\n');
      
      setupLogBox.setContent(content || '{gray-fg}No logs yet...{/gray-fg}');
      setupLogBox.setScrollPerc(100);
      setupScreen.render();
    };

    // Интервал обновления логов
    const logUpdateInterval = setInterval(updateSetupLogs, 500);

    // Заголовок
    blessed.box({
      parent: mainBox,
      top: 1,
      left: 'center',
      width: '90%',
      height: 3,
      content: '{center}{bold}WiFi TUI - Unified Router Management{/bold}{/center}\n{center}Please configure your router connection{/center}',
      tags: true
    });

    // Форма
    const form = blessed.form({
      parent: mainBox,
      top: 4,
      left: 2,
      width: '96%',
      height: 18,
      keys: true,
      vi: true
    });

    // IP Input
    blessed.text({
      parent: form,
      top: 0,
      left: 2,
      content: 'Router IP:'
    });

    const ipInput = blessed.textbox({
      parent: form,
      top: 0,
      left: 15,
      width: 30,
      height: 3,
      border: { type: 'line' },
      style: {
        focus: { border: { fg: 'yellow' }, bg: 'black', fg: 'white' },
        border: { fg: 'gray' },
        bg: 'black',
        fg: 'white'
      },
      keys: true,
      mouse: true,
      value: '192.168.1.1'
    });

    // Username Input
    blessed.text({
      parent: form,
      top: 4,
      left: 2,
      content: 'Username:'
    });

    const usernameInput = blessed.textbox({
      parent: form,
      top: 4,
      left: 15,
      width: 30,
      height: 3,
      border: { type: 'line' },
      style: {
        focus: { border: { fg: 'yellow' }, bg: 'black', fg: 'white' },
        border: { fg: 'gray' },
        bg: 'black',
        fg: 'white'
      },
      keys: true,
      mouse: true,
      value: 'admin'
    });

    // Password Input
    blessed.text({
      parent: form,
      top: 8,
      left: 2,
      content: 'Password:'
    });

    const passwordInput = blessed.textbox({
      parent: form,
      top: 8,
      left: 15,
      width: 30,
      height: 3,
      border: { type: 'line' },
      style: {
        focus: { border: { fg: 'yellow' }, bg: 'black', fg: 'white' },
        border: { fg: 'gray' },
        bg: 'black',
        fg: 'white'
      },
      keys: true,
      mouse: true
      // password is visible for easier input
    });

    // HTTPS Checkbox (enabled by default for modern routers)
    const httpsCheckbox = blessed.checkbox({
      parent: form,
      top: 12,
      left: 2,
      content: 'Use HTTPS',
      checked: true,
      mouse: true,
      keys: true,
      style: {
        focus: { bg: 'blue', fg: 'white' },
        bg: 'black',
        fg: 'white'
      }
    });

    // Error box for validation messages
    const errorBox = blessed.box({
      parent: form,
      top: 13,
      left: 2,
      width: '90%',
      height: 2,
      content: '',
      tags: true,
      style: { fg: 'red' }
    });

    // Кнопка Submit
    const submitButton = blessed.button({
      parent: form,
      top: 15,
      left: 'center',
      width: 20,
      height: 3,
      content: '{center}Continue →{/center}',
      tags: true,
      border: { type: 'line' },
      style: {
        focus: { bg: 'green', fg: 'white', border: { fg: 'green' } },
        border: { fg: 'green' },
        bg: 'black',
        fg: 'green'
      },
      mouse: true
    });

    // Инфо внизу формы
    blessed.box({
      parent: mainBox,
      bottom: 0,
      left: 'center',
      width: '90%',
      height: 2,
      content: '{center}Tab: Navigate | Enter: Edit/Submit | Ctrl+L: Copy Logs | Ctrl+E: Export Logs{/center}',
      tags: true,
      style: { fg: 'gray' }
    });

    // Promise для ожидания результата
    return new Promise((resolve) => {
      let formSubmitted = false;
      let isInputActive = false;

      // Helper для активации input режима
      const activateInput = (input: any) => {
        if (isInputActive) return;
        isInputActive = true;
        input.readInput(() => {
          isInputActive = false;
          setupScreen.render();
        });
      };

      // Клик мышью на поля ввода - активировать ввод
      ipInput.on('click', () => {
        ipInput.focus();
        activateInput(ipInput);
      });

      usernameInput.on('click', () => {
        usernameInput.focus();
        activateInput(usernameInput);
      });

      passwordInput.on('click', () => {
        passwordInput.focus();
        activateInput(passwordInput);
      });

      // Enter на полях - активировать ввод
      ipInput.key('enter', () => {
        activateInput(ipInput);
      });

      usernameInput.key('enter', () => {
        activateInput(usernameInput);
      });

      passwordInput.key('enter', () => {
        activateInput(passwordInput);
      });

      // Копирование логов (Ctrl+L)
      setupScreen.key(['C-l'], async () => {
        try {
          const logs = getLogs();
          const logText = logs
            .map(l => {
              const time = l.timestamp ? new Date(l.timestamp).toISOString() : '';
              return `[${l.level.toUpperCase()}] ${time} ${l.f}: ${l.e}`;
            })
            .join('\n');

          let command: string;
          if (process.platform === 'darwin') {
            command = `echo "${logText.replace(/"/g, '\\"').replace(/\n/g, '\\n')}" | pbcopy`;
          } else if (process.platform === 'linux') {
            command = `echo "${logText.replace(/"/g, '\\"').replace(/\n/g, '\\n')}" | xclip -selection clipboard 2>/dev/null || echo "${logText.replace(/"/g, '\\"').replace(/\n/g, '\\n')}" | xsel --clipboard`;
          } else {
            command = `echo ${logText.replace(/"/g, '\\"')} | clip`;
          }

          await execAsync(command);
          
          // Показываем уведомление
          const notification = blessed.box({
            parent: setupScreen,
            top: 'center',
            left: 'center',
            width: 'shrink',
            height: 'shrink',
            padding: 1,
            content: '{green-fg}✓ Logs copied to clipboard!{/green-fg}',
            tags: true,
            border: { type: 'line' },
            style: { border: { fg: 'green' }, fg: 'green' }
          });
          setupScreen.render();
          setTimeout(() => {
            notification.destroy();
            setupScreen.render();
          }, 2000);
        } catch (error) {
          log(error as Error, 'setupScreen.copyLogs', {});
        }
      });

      // Экспорт логов в файл (Ctrl+E)
      setupScreen.key(['C-e'], async () => {
        try {
          const logs = getLogs();
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
          const filename = `wifi-tui-logs-${timestamp}.txt`;
          const filepath = path.join(process.cwd(), filename);

          const logText = logs
            .map(l => {
              const time = l.timestamp ? new Date(l.timestamp).toISOString() : '';
              return `[${l.level.toUpperCase()}] ${time} ${l.f}: ${l.e}`;
            })
            .join('\n');

          fs.writeFileSync(filepath, logText, 'utf-8');

          const notification = blessed.box({
            parent: setupScreen,
            top: 'center',
            left: 'center',
            width: 'shrink',
            height: 'shrink',
            padding: 1,
            content: `{green-fg}✓ Logs exported to: ${filename}{/green-fg}`,
            tags: true,
            border: { type: 'line' },
            style: { border: { fg: 'green' }, fg: 'green' }
          });
          setupScreen.render();
          setTimeout(() => {
            notification.destroy();
            setupScreen.render();
          }, 3000);
        } catch (error) {
          log(error as Error, 'setupScreen.exportLogs', {});
        }
      });

      // Submit
      submitButton.on('press', async () => {
        const routerConfig: RouterConfig = {
          ip: ipInput.getValue().trim(),
          username: usernameInput.getValue().trim(),
          password: passwordInput.getValue(),
          timeout: 5000,
          useHttps: httpsCheckbox.checked
        };

        // Validate configuration format
        const validation = this.validateRouterConfig(routerConfig);
        
        if (!validation.valid) {
          errorBox.setContent(`{red-fg}✗ ${validation.error}{/red-fg}`);
          setupScreen.render();
          
          setTimeout(() => {
            errorBox.setContent('');
            setupScreen.render();
          }, 5000);
          
          return;
        }

        // Show testing message
        errorBox.setContent('{yellow-fg}⏳ Testing connection to router...{/yellow-fg}');
        setupScreen.render();

        // Test connection to router
        try {
          const testRouter = new RouterModule(routerConfig);
          await testRouter.init();
          
          // Успешное подключение
          errorBox.setContent('{green-fg}✓ Connection successful!{/green-fg}');
          setupScreen.render();

          registry.register(testRouter);
          registry.markInitialized('RouterModule'); // Уже инициализирован
          this.routerEnabled = true;
          
          formSubmitted = true;
          
          // Останавливаем обновление логов
          clearInterval(logUpdateInterval);
          
          setTimeout(() => {
            setupScreen.destroy();
            resolve();
          }, 500);

        } catch (error) {
          // Ошибка подключения
          errorBox.setContent(`{red-fg}✗ ${(error as Error).message}{/red-fg}`);
          setupScreen.render();
          updateSetupLogs(); // Обновляем логи чтобы показать ошибку
          
          setTimeout(() => {
            errorBox.setContent('');
            setupScreen.render();
          }, 5000);
        }
      });

      // Enter на submit button
      submitButton.key('enter', () => {
        submitButton.press();
      });

      // НЕ РАЗРЕШАЕМ закрытие без настройки
      setupScreen.key(['escape', 'q', 'C-c'], () => {
        const msg = blessed.message({
          parent: setupScreen,
          top: 'center',
          left: 'center',
          width: '50%',
          height: 7,
          border: { type: 'line' },
          style: { border: { fg: 'red' } },
          tags: true
        });
        
        msg.display('{center}{red-fg}Router configuration is required!{/red-fg}\n\nPlease fill in the router settings\nand press Continue.{/center}', 3, () => {
          setupScreen.render();
        });
      });

      // Tab navigation
      form.on('element focus', (el: any) => {
        setupScreen.render();
      });

      // Focus на первый элемент
      ipInput.focus();
      setupScreen.render();
    });
  }

  private menuBox!: blessed.Widgets.BoxElement;
  private actionButtons: blessed.Widgets.ButtonElement[] = [];

  private createUI(): void {
    this.screen = blessed.screen({
      smartCSR: true,
      title: 'WiFi TUI - Unified Interface',
      mouse: true
    });

    // Подсказка с командами вверху
    blessed.box({
      parent: this.screen,
      top: 0,
      left: 0,
      width: '100%',
      height: 1,
      content: ' {bold}[B]{/bold}=Block {bold}[U]{/bold}=Unblock {bold}[D]{/bold}=Delete {bold}[R]{/bold}=Rename {bold}[↑↓]{/bold}=Select {bold}[Q]{/bold}=Quit ',
      tags: true,
      style: {
        fg: 'white',
        bg: 'blue'
      }
    });

    this.createDeviceList();
    this.createStatusBox();
    this.createRouterBox();
    this.createMenuBox();
    this.createLogBox();
    this.createHelpBox();
  }

  private createDeviceList(): void {
    this.deviceList = blessed.list({
      parent: this.screen,
      label: ' Devices ',
      top: 1,
      left: 0,
      width: '100%',
      height: '50%',
      border: { type: 'line' },
      style: {
        selected: { bg: 'blue', fg: 'white' },
        border: { fg: 'cyan' },
        item: { fg: 'white' }
      },
      tags: true,
      keys: true,
      vi: true,
      mouse: true,
      scrollable: true,
      scrollbar: {
        ch: '█',
        style: { bg: 'blue' }
      }
    });

    // Трекинг для двойного клика
    let lastClickTime = 0;
    let lastClickIndex = -1;

    // Обработка выбора через клик или enter
    this.deviceList.on('select', (_item: any, index: number) => {
      const now = Date.now();
      const timeDiff = now - lastClickTime;
      
      // Двойной клик - если тот же элемент и меньше 500мс между кликами
      if (index === lastClickIndex && timeDiff < 500) {
        this.renameSelectedDevice();
        lastClickTime = 0;
        lastClickIndex = -1;
      } else {
        this.selectedDeviceIndex = index;
        this.deviceList.select(index);
        this.updateDeviceStatus();
        this.screen.render();
        lastClickTime = now;
        lastClickIndex = index;
      }
    });

    // Синхронизация выбора - каждые 100мс проверяем что выбрано в списке
    setInterval(() => {
      const listSelected = (this.deviceList as any).selected;
      if (listSelected !== undefined && listSelected !== this.selectedDeviceIndex) {
        this.selectedDeviceIndex = listSelected;
        this.updateDeviceStatus();
        this.screen.render();
      }
    }, 100);

    // Клавиши B и U для блокировки/разблокировки
    this.deviceList.key(['b', 'B'], () => {
      const device = this.getSelectedDevice();
      if (device) {
        this.blockOnRouter(device.mac);
      }
    });

    this.deviceList.key(['u', 'U'], () => {
      const device = this.getSelectedDevice();
      if (device) {
        this.unblockOnRouter(device.mac);
      }
    });

    // Клавиша R для переименования
    this.deviceList.key(['r', 'R'], () => {
      this.renameSelectedDevice();
    });

    // Клавиша D для Delete (удалить из списка)
    this.deviceList.key(['d', 'D'], () => {
      const device = this.getSelectedDevice();
      if (device) {
        this.deleteDevice(device.mac);
      }
    });
  }

  /**
   * Удалить устройство из списка
   */
  private async deleteDevice(mac: string): Promise<void> {
    const scanner = registry.get('ScannerModule') as ScannerModule;
    const device = scanner.getDevice(mac);
    
    if (!device) return;

    const deviceName = device.customName || device.hostname || device.ip || mac;
    
    if (scanner.deleteDevice(mac)) {
      this.devices = scanner.getDevices();
      this.updateDeviceList();
      this.updateDeviceStatus();
      
      // Также блокируем на роутере чтобы не могло переподключиться
      if (this.routerEnabled) {
        const router = registry.get('RouterModule') as unknown as RouterModule;
        if (router) {
          try {
            await router.blockDeviceOnRouter(mac);
            this.showNotification(`Deleted & Blocked: ${deviceName}`, 'red');
          } catch (e) {
            this.showNotification(`Deleted: ${deviceName}`, 'yellow');
          }
        }
      } else {
        this.showNotification(`Deleted: ${deviceName}`, 'yellow');
      }
    }
    this.screen.render();
  }

  private createStatusBox(): void {
    this.statusBox = blessed.box({
      parent: this.screen,
      label: ' Device Info ',
      top: '56%',
      left: 0,
      width: '50%',
      height: 11,
      border: { type: 'line' },
      style: { border: { fg: 'cyan' } },
      scrollable: true,
      tags: true,
      content: 'Select a device to view details'
    });
  }

  private createRouterBox(): void {
    this.routerBox = blessed.box({
      parent: this.screen,
      label: this.routerEnabled ? ' Router (Connected) ' : ' Router (Disconnected) ',
      top: '56%',
      left: '50%',
      width: '50%',
      height: 11,
      border: { type: 'line' },
      style: { border: { fg: this.routerEnabled ? 'green' : 'red' } },
      scrollable: true,
      tags: true,
      content: this.routerEnabled 
        ? '{green-fg}✓ Connected{/green-fg}'
        : '{red-fg}✗ Not connected{/red-fg}'
    });
  }

  private createMenuBox(): void {
    this.menuBox = blessed.box({
      parent: this.screen,
      label: ' Actions ',
      top: '50%',
      left: 0,
      width: '100%',
      height: 5,
      border: { type: 'line' },
      style: { border: { fg: 'magenta' } }
    });

    // Одна строка кнопок
    let col = 1;
    
    this.createButton(this.menuBox, 1, col, 'Scan', 'cyan', async () => {
      await this.performInitialScan();
    });
    col += 8;

    this.createButton(this.menuBox, 1, col, 'Reboot', 'red', async () => {
      if (this.routerEnabled) await this.confirmAndRebootRouter();
    });
    col += 10;

    this.createButton(this.menuBox, 1, col, 'Explorer', 'magenta', async () => {
      await this.openRouterExplorer();
    });
    col += 12;

    this.createButton(this.menuBox, 1, col, 'Settings', 'yellow', async () => {
      await this.openRouterSettings();
    });
    col += 12;

    this.createButton(this.menuBox, 1, col, 'Logs', 'yellow', async () => {
      await this.copyLogsToClipboard();
    });
    col += 8;

    this.createButton(this.menuBox, 1, col, 'Help', 'green', () => {
      this.showHelp = !this.showHelp;
      this.helpBox.toggle();
      this.screen.render();
    });
    col += 8;

    this.createButton(this.menuBox, 1, col, 'Quit', 'red', () => {
      this.stop();
      process.exit(0);
    });
  }

  private createButton(
    parent: blessed.Widgets.BoxElement,
    top: number,
    left: number,
    label: string,
    color: string,
    onClick: () => void
  ): blessed.Widgets.ButtonElement {
    const btn = blessed.button({
      parent: parent,
      top: top,
      left: left,
      width: label.length + 2,
      height: 1,
      content: `[${label}]`,
      style: {
        fg: color,
        focus: { bg: color, fg: 'black' },
        hover: { bg: color, fg: 'black' }
      },
      mouse: true,
      keys: true
    });

    btn.on('press', onClick);
    btn.on('click', onClick);
    
    this.actionButtons.push(btn);
    return btn;
  }

  private async confirmAndRebootRouter(): Promise<void> {
    const confirmBox = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: 50,
      height: 9,
      border: { type: 'line' },
      style: { border: { fg: 'red' } },
      label: ' Confirm Reboot ',
      tags: true,
      content: '\n{center}{red-fg}Are you sure you want to reboot the router?{/red-fg}{/center}\n\n{center}This will disconnect all devices temporarily.{/center}'
    });

    const btnYes = blessed.button({
      parent: confirmBox,
      bottom: 1,
      left: 10,
      width: 10,
      height: 1,
      content: '[Yes]',
      style: { fg: 'red', focus: { bg: 'red', fg: 'white' } },
      mouse: true
    });

    const btnNo = blessed.button({
      parent: confirmBox,
      bottom: 1,
      right: 10,
      width: 10,
      height: 1,
      content: '[No]',
      style: { fg: 'green', focus: { bg: 'green', fg: 'white' } },
      mouse: true
    });

    btnYes.on('press', async () => {
      confirmBox.destroy();
      await this.rebootRouter();
      this.screen.render();
    });

    btnNo.on('press', () => {
      confirmBox.destroy();
      this.screen.render();
    });

    confirmBox.key(['escape', 'n'], () => {
      confirmBox.destroy();
      this.screen.render();
    });

    confirmBox.key(['y'], async () => {
      confirmBox.destroy();
      await this.rebootRouter();
      this.screen.render();
    });

    btnNo.focus();
    this.screen.render();
  }

  private async showRouterDevices(): Promise<void> {
    const router = registry.get('RouterModule') as unknown as RouterModule;
    if (!router) return;

    try {
      this.showNotification('Loading router devices...', 'cyan');
      const devices = await router.getConnectedDevices();
      const scanner = registry.get('ScannerModule') as ScannerModule;
      const appDevices = scanner.getDevices();
      
      const devicesBox = blessed.box({
        parent: this.screen,
        top: 'center',
        left: 'center',
        width: '90%',
        height: '80%',
        border: { type: 'line' },
        style: { border: { fg: 'cyan' } },
        label: ' Router Devices Debug Info (Esc to close) ',
        scrollable: true,
        keys: true,
        vi: true,
        mouse: true,
        tags: true
      });

      let content = `{bold}{yellow-fg}=== DEBUG INFO ==={/yellow-fg}{/bold}\n\n`;
      content += `{bold}Router devices:{/bold} ${devices.length}\n`;
      content += `{bold}App devices:{/bold} ${appDevices.length}\n\n`;
      
      content += `{bold}{cyan-fg}=== ROUTER DEVICES (RAW) ==={/cyan-fg}{/bold}\n\n`;
      
      if (devices.length === 0) {
        content += '{yellow-fg}No devices found on router{/yellow-fg}\n';
      } else {
        devices.forEach((d: any, i: number) => {
          const name = d.HostName || d.hostname || '-';
          const ip = d.IPAddress || d.ip || '-';
          const mac = (d.MACAddress || d.mac || '-').toUpperCase();
          const active = d.Active === true ? '{green-fg}ONLINE{/green-fg}' : '{red-fg}OFFLINE{/red-fg}';
          
          // Проверяем есть ли в приложении
          const cleanMac = mac.toLowerCase().replace(/[^0-9a-f:]/g, '');
          const inApp = appDevices.some(ad => ad.mac === cleanMac);
          const appStatus = inApp ? '{green-fg}[IN APP]{/green-fg}' : '{yellow-fg}[NOT IN APP]{/yellow-fg}';
          
          content += `{bold}${i + 1}. ${name}{/bold} ${appStatus}\n`;
          content += `   MAC: ${mac}\n`;
          content += `   IP: ${ip}\n`;
          content += `   Status: ${active}\n`;
          
          // Показываем все поля устройства для отладки
          const allKeys = Object.keys(d).filter(k => !['HostName', 'hostname', 'IPAddress', 'ip', 'MACAddress', 'mac', 'Active', 'active'].includes(k));
          if (allKeys.length > 0) {
            content += `   {dim}Other: ${allKeys.map(k => `${k}=${JSON.stringify(d[k])}`).join(', ')}{/dim}\n`;
          }
          content += '\n';
        });
      }
      
      content += `\n{bold}{green-fg}=== APP DEVICES ==={/green-fg}{/bold}\n\n`;
      appDevices.forEach((d, i) => {
        const status = d.isOnline ? '{green-fg}ONLINE{/green-fg}' : '{red-fg}OFFLINE{/red-fg}';
        content += `${i + 1}. ${d.hostname || d.ip} | MAC: ${d.mac.toUpperCase()} | ${status}\n`;
      });

      devicesBox.setContent(content);

      // Кнопка синхронизации
      const btnSync = blessed.button({
        parent: devicesBox,
        bottom: 0,
        left: 2,
        width: 20,
        height: 1,
        content: '[Sync to App]',
        style: { fg: 'green', focus: { bg: 'green', fg: 'white' } },
        mouse: true
      });

      btnSync.on('press', async () => {
        scanner.addRouterDevices(devices);
        this.showNotification(`Synced ${devices.length} devices from router`, 'green');
        devicesBox.destroy();
        this.screen.render();
      });

      const btnClose = blessed.button({
        parent: devicesBox,
        bottom: 0,
        right: 2,
        width: 12,
        height: 1,
        content: '[Close]',
        style: { fg: 'red', focus: { bg: 'red', fg: 'white' } },
        mouse: true
      });

      btnClose.on('press', () => {
        devicesBox.destroy();
        this.screen.render();
      });

      devicesBox.key(['escape', 'q'], () => {
        devicesBox.destroy();
        this.screen.render();
      });

      devicesBox.focus();
      this.screen.render();
    } catch (error) {
      this.showNotification(`Error: ${(error as Error).message}`, 'red');
    }
  }

  private createLogBox(): void {
    this.logBox = blessed.box({
      parent: this.screen,
      label: ' Logs ',
      bottom: 0,
      left: 0,
      width: '100%',
      height: '30%',
      border: { type: 'line' },
      style: { 
        border: { fg: 'yellow' },
        fg: 'white',
        bg: 'black'
      },
      tags: true,
      scrollable: true,
      alwaysScroll: true,
      mouse: true,
      scrollbar: {
        ch: '█',
        style: { bg: 'yellow' }
      },
      content: 'System logs will appear here...'
    });
  }

  private createHelpBox(): void {
    this.helpBox = blessed.box({
      parent: this.screen,
      label: ' Help ',
      top: 'center',
      left: 'center',
      width: '70%',
      height: '60%',
      border: { type: 'line' },
      style: { border: { fg: 'green' } },
      hidden: true,
      tags: true,
      content: this.getHelpText()
    });

    const btnCloseHelp = blessed.button({
      parent: this.helpBox,
      bottom: 1,
      left: 'center',
      width: 12,
      height: 1,
      content: '[Close]',
      style: { fg: 'red', focus: { bg: 'red', fg: 'white' } },
      mouse: true
    });

    btnCloseHelp.on('press', () => {
      this.showHelp = false;
      this.helpBox.hide();
      this.screen.render();
    });
  }

  private getHelpText(): string {
    return `
{bold}{cyan-fg}WiFi TUI - Network Management Tool{/cyan-fg}{/bold}

{yellow-fg}Device Actions:{/yellow-fg}
  • {bold}Block Local{/bold} - Block selected device using local firewall
  • {bold}Unblock Local{/bold} - Remove local firewall block
  • {bold}Block on Router{/bold} - Block device via router MAC filter
  • {bold}Unblock on Router{/bold} - Remove router MAC filter block

{yellow-fg}Scan & Filter:{/yellow-fg}
  • {bold}Rescan Network{/bold} - Refresh the list of network devices
  • {bold}Toggle Online Filter{/bold} - Show only online devices

{yellow-fg}Router Control:{/yellow-fg}
  • {bold}Reboot Router{/bold} - Restart the router (requires confirmation)
  • {bold}Router Explorer{/bold} - Interactive API testing tool
  • {bold}Router Settings{/bold} - Configure router connection
  • {bold}Router Devices{/bold} - View devices connected to router

{yellow-fg}Logs & System:{/yellow-fg}
  • {bold}Copy Logs{/bold} - Copy all logs to clipboard
  • {bold}Export Logs{/bold} - Save logs to file
  • {bold}Help{/bold} - Show this help window
  • {bold}Quit{/bold} - Exit the application

{dim}Click any button to perform the action.
Use mouse to scroll lists and select devices.{/dim}
    `.trim();
  }

  private setupKeyBindings(): void {
    // Quit - only Ctrl+C and Q
    this.screen.key(['C-c'], () => {
      this.stop();
      process.exit(0);
    });

    // Escape closes modals or quits if no modal
    this.screen.key(['escape'], () => {
      if (this.showHelp) {
        this.showHelp = false;
        this.helpBox.hide();
        this.screen.render();
      }
    });

    // Arrow keys for navigation
    this.screen.key(['up', 'down'], () => {
      this.updateDeviceStatus();
      this.screen.render();
    });
  }

  private async openRouterExplorer(): Promise<void> {
    const router = this.routerEnabled ? (registry.get('RouterModule') as unknown as RouterModule) : null;

    // Главный контейнер
    const explorerBox = blessed.box({
      parent: this.screen,
      label: ' Router Explorer (↑↓ выбор, Enter выполнить, Esc закрыть) ',
      top: 'center',
      left: 'center',
      width: '85%',
      height: '85%',
      border: { type: 'line' },
      style: { 
        border: { fg: 'magenta' },
        bg: 'black'
      }
    });

    // Меню слева
    const menuItems = [
      '🔍 Найти методы блокировки',
      '📡 Сканировать OID устройств', 
      '📄 Поиск через страницы',
      '🗂️ Структура lanhosts (raw)',
      '🔌 Статус роутера',
      '📋 Список устройств роутера',
      '❌ Закрыть'
    ];

    const menuList = blessed.list({
      parent: explorerBox,
      label: ' Команды ',
      top: 0,
      left: 0,
      width: '35%',
      height: '100%-2',
      border: { type: 'line' },
      style: {
        selected: { bg: 'blue', fg: 'white', bold: true },
        border: { fg: 'cyan' },
        item: { fg: 'white' }
      },
      keys: true,
      vi: true,
      mouse: true,
      items: menuItems
    });

    // Результат справа
    const outputBox = blessed.box({
      parent: explorerBox,
      label: ' Результат ',
      top: 0,
      left: '35%',
      width: '65%',
      height: '100%-2',
      border: { type: 'line' },
      style: { border: { fg: 'green' } },
      scrollable: true,
      keys: true,
      vi: true,
      mouse: true,
      scrollbar: {
        ch: '█',
        style: { bg: 'green' }
      },
      tags: true,
      content: router ? 
`{bold}{cyan-fg}Router Explorer{/cyan-fg}{/bold}
{green-fg}✓ Роутер подключен{/green-fg}

{yellow-fg}Выберите команду слева
и нажмите Enter{/yellow-fg}

{bold}Рекомендуется начать с:{/bold}
{cyan-fg}→ Найти методы блокировки{/cyan-fg}

Это покажет какие API
поддерживает ваш роутер
для блокировки устройств.
` :
`{bold}{red-fg}Router Explorer{/red-fg}{/bold}
{yellow-fg}⚠ Роутер не подключен{/yellow-fg}

Перезапустите приложение
и подключитесь к роутеру.
`
    });

    // Флаг что окно закрыто
    let isClosed = false;
    
    // Функция закрытия
    const closeExplorer = () => {
      if (isClosed) return;
      isClosed = true;
      
      try {
        // Удаляем из родителя
        this.screen.remove(explorerBox);
        
        // Уничтожаем
        explorerBox.destroy();
      } catch (e) {
        // Игнорируем ошибки при закрытии
      }
      
      // Возвращаем фокус и рендерим
      this.deviceList.focus();
      this.screen.render();
    };

    // Выполнение команды
    const executeCommand = async (index: number) => {
      if (!router && index < 6) {
        outputBox.setContent('{red-fg}Роутер не подключен!{/red-fg}');
        info('[EXPLORER] Router not connected', 'Explorer', {});
        this.screen.render();
        return;
      }

      outputBox.setContent('{yellow-fg}Выполняется...{/yellow-fg}');
      this.screen.render();

      try {
        switch (index) {
          case 0: // Найти методы блокировки
            info('[EXPLORER] Searching blocking methods...', 'Explorer', {});
            outputBox.setContent('{cyan-fg}Поиск методов блокировки...{/cyan-fg}\n\n');
            this.screen.render();
            const methods = await router!.discoverBlockingMethods();
            const supported = methods.filter(m => m.supported);
            let content = `{bold}Найдено методов: ${supported.length}{/bold}\n\n`;
            if (supported.length > 0) {
              for (const m of supported) {
                content += `{green-fg}✓ ${m.oid}{/green-fg}\n  ${m.details}\n\n`;
                info(`[EXPLORER] Found: ${m.oid}`, 'Explorer', {});
              }
            } else {
              content += `{red-fg}Методы блокировки не найдены{/red-fg}\n\n`;
              content += `{yellow-fg}Проверено ${methods.length} OID{/yellow-fg}\n`;
              info(`[EXPLORER] No blocking methods found (tested ${methods.length} OIDs)`, 'Explorer', {});
            }
            outputBox.setContent(content);
            break;

          case 1: // Сканировать OID
            info('[EXPLORER] Scanning OIDs...', 'Explorer', {});
            outputBox.setContent('{cyan-fg}Сканирование OID...{/cyan-fg}\n\n');
            this.screen.render();
            const oids = await router!.discoverOids();
            const withData = oids.filter(o => o.hasData);
            let oidContent = `{bold}Найдено OID с данными: ${withData.length}{/bold}\n\n`;
            for (const o of withData.slice(0, 20)) {
              oidContent += `{green-fg}✓ ${o.oid}{/green-fg}\n  ${o.sample.substring(0, 60)}...\n\n`;
            }
            info(`[EXPLORER] Found ${withData.length} OIDs with data`, 'Explorer', {});
            outputBox.setContent(oidContent);
            break;

          case 2: // Поиск через страницы
            info('[EXPLORER] Searching via pages...', 'Explorer', {});
            outputBox.setContent('{cyan-fg}Поиск устройств через страницы...{/cyan-fg}\n\n');
            this.screen.render();
            const pageDevices = await router!.findDevicesViaPages();
            let pageContent = `{bold}Найдено устройств: ${pageDevices.length}{/bold}\n\n`;
            for (const d of pageDevices.slice(0, 15)) {
              const mac = d.MACAddress || d.mac || 'N/A';
              const ip = d.IPAddress || d.ip || 'N/A';
              const name = d.HostName || d.hostname || '';
              pageContent += `${name || ip} | ${mac}\n`;
            }
            info(`[EXPLORER] Found ${pageDevices.length} devices via pages`, 'Explorer', {});
            outputBox.setContent(pageContent || '{yellow-fg}Устройства не найдены{/yellow-fg}');
            break;

          case 3: // Raw lanhosts
            info('[EXPLORER] Getting raw lanhosts...', 'Explorer', {});
            outputBox.setContent('{cyan-fg}Получение структуры lanhosts...{/cyan-fg}\n\n');
            this.screen.render();
            const raw = await router!.getRawEndpoint('lanhosts');
            const rawStr = JSON.stringify(raw, null, 2);
            info(`[EXPLORER] Got lanhosts: ${rawStr.length} bytes`, 'Explorer', {});
            outputBox.setContent(`{bold}Структура lanhosts:{/bold}\n\n${rawStr.substring(0, 2000)}`);
            break;

          case 4: // Статус роутера
            const stats = router!.getStats();
            info(`[EXPLORER] Router status: connected=${stats.connected}, devices=${stats.connectedDevices}`, 'Explorer', {});
            outputBox.setContent(
`{bold}Статус роутера:{/bold}

Подключен: ${stats.connected ? '{green-fg}Да{/green-fg}' : '{red-fg}Нет{/red-fg}'}
WAN IP: ${stats.wanIp || 'N/A'}
Uptime: ${stats.uptime ? Math.floor(stats.uptime / 3600) + ' часов' : 'N/A'}
Устройств: ${stats.connectedDevices || 'N/A'}
`);
            break;

          case 5: // Список устройств роутера
            info('[EXPLORER] Loading router devices...', 'Explorer', {});
            outputBox.setContent('{cyan-fg}Загрузка устройств...{/cyan-fg}\n\n');
            this.screen.render();
            const devices = await router!.getConnectedDevices();
            let devContent = `{bold}Устройств на роутере: ${devices.length}{/bold}\n\n`;
            const activeDevices = devices.filter((d: any) => d.Active === true);
            devContent += `{green-fg}Активных: ${activeDevices.length}{/green-fg}\n\n`;
            for (const d of devices.slice(0, 20)) {
              const mac = (d.MACAddress || d.mac || 'N/A').toUpperCase();
              const ip = d.IPAddress || d.ip || 'N/A';
              const name = d.HostName || d.hostname || '-';
              const active = d.Active === true ? '{green-fg}●{/green-fg}' : '{red-fg}○{/red-fg}';
              devContent += `${active} ${name.substring(0, 15).padEnd(15)} ${ip.padEnd(15)} ${mac}\n`;
            }
            info(`[EXPLORER] Found ${devices.length} devices (${activeDevices.length} active)`, 'Explorer', {});
            outputBox.setContent(devContent);
            break;

          case 6: // Закрыть
            closeExplorer();
            return;
        }
      } catch (error) {
        const errMsg = (error as Error).message;
        outputBox.setContent(`{red-fg}Ошибка: ${errMsg}{/red-fg}`);
        log(error as Error, 'Explorer.executeCommand', { index });
      }
      
      this.updateLogs(); // Обновляем панель логов
      this.screen.render();
    };

    // Enter на списке - выполнить
    menuList.on('select', (_item: any, index: number) => {
      executeCommand(index);
    });

    // Escape - закрыть (на всех элементах)
    explorerBox.key(['escape', 'q'], closeExplorer);
    menuList.key(['escape', 'q'], closeExplorer);
    outputBox.key(['escape', 'q'], closeExplorer);

    // Tab - переключение между меню и результатом
    const switchFocus = () => {
      if ((menuList as any).focused) {
        outputBox.focus();
      } else {
        menuList.focus();
      }
      this.screen.render();
    };
    explorerBox.key(['tab'], switchFocus);
    menuList.key(['tab'], switchFocus);
    outputBox.key(['tab'], switchFocus);

    explorerBox.show();
    menuList.focus();
    menuList.select(0);
    this.screen.render();
  }

  private async openRouterSettings(): Promise<void> {
    // Создаем модальное окно настроек
    const settingsBox = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '70%',
      height: '70%',
      border: { type: 'line' },
      style: { border: { fg: 'cyan' } },
      label: ' Router Settings (Esc to close) '
    });

    // Заголовок
    blessed.box({
      parent: settingsBox,
      top: 1,
      left: 'center',
      width: '90%',
      height: 3,
      content: '{center}{bold}Router Configuration{/bold}{/center}\n{center}Update router connection settings{/center}',
      tags: true
    });

    // Форма
    const form = blessed.form({
      parent: settingsBox,
      top: 5,
      left: 2,
      width: '96%',
      height: 20,
      keys: true,
      vi: true
    });

    // Текущий роутер
    const router = this.routerEnabled ? (registry.get('RouterModule') as unknown as RouterModule) : null;
    const currentConfig = router ? (router as any).config : null;

    // Status
    blessed.box({
      parent: form,
      top: 0,
      left: 2,
      width: '96%',
      height: 3,
      content: this.routerEnabled 
        ? `{green-fg}✓{/green-fg} Router Connected: ${currentConfig?.ip || 'N/A'}`
        : '{yellow-fg}⚠{/yellow-fg} Router Disabled',
      tags: true
    });

    // IP Input
    blessed.text({
      parent: form,
      top: 4,
      left: 2,
      content: 'Router IP:'
    });

    const ipInput = blessed.textbox({
      parent: form,
      top: 4,
      left: 15,
      width: 30,
      height: 1,
      border: { type: 'line' },
      style: {
        focus: { border: { fg: 'yellow' } },
        border: { fg: 'gray' }
      },
      inputOnFocus: true,
      value: currentConfig?.ip || '192.168.1.1'
    });

    // Username Input
    blessed.text({
      parent: form,
      top: 6,
      left: 2,
      content: 'Username:'
    });

    const usernameInput = blessed.textbox({
      parent: form,
      top: 6,
      left: 15,
      width: 30,
      height: 1,
      border: { type: 'line' },
      style: {
        focus: { border: { fg: 'yellow' } },
        border: { fg: 'gray' }
      },
      inputOnFocus: true,
      value: currentConfig?.username || 'admin'
    });

    // Password Input
    blessed.text({
      parent: form,
      top: 8,
      left: 2,
      content: 'Password:'
    });

    const passwordInput = blessed.textbox({
      parent: form,
      top: 8,
      left: 15,
      width: 30,
      height: 1,
      border: { type: 'line' },
      style: {
        focus: { border: { fg: 'yellow' } },
        border: { fg: 'gray' }
      },
      inputOnFocus: true,
      censor: true,
      value: currentConfig?.password || ''
    });

    // HTTPS Checkbox
    const httpsCheckbox = blessed.checkbox({
      parent: form,
      top: 10,
      left: 2,
      content: 'Use HTTPS',
      checked: currentConfig?.useHttps || false,
      mouse: true,
      keys: true,
      style: {
        focus: { bg: 'blue', fg: 'white' }
      }
    });

    // Кнопки
    const applyButton = blessed.button({
      parent: form,
      top: 13,
      left: 2,
      width: 18,
      height: 3,
      content: '{center}Apply & Reconnect{/center}',
      tags: true,
      border: { type: 'line' },
      style: {
        focus: { bg: 'green', fg: 'white', border: { fg: 'green' } },
        border: { fg: 'gray' }
      },
      mouse: true
    });

    const disableButton = blessed.button({
      parent: form,
      top: 13,
      left: 23,
      width: 15,
      height: 3,
      content: '{center}Disable Router{/center}',
      tags: true,
      border: { type: 'line' },
      style: {
        focus: { bg: 'red', fg: 'white', border: { fg: 'red' } },
        border: { fg: 'gray' }
      },
      mouse: true
    });

    const cancelButton = blessed.button({
      parent: form,
      top: 13,
      left: 41,
      width: 12,
      height: 3,
      content: '{center}Cancel{/center}',
      tags: true,
      border: { type: 'line' },
      style: {
        focus: { bg: 'yellow', fg: 'black', border: { fg: 'yellow' } },
        border: { fg: 'gray' }
      },
      mouse: true
    });

    // Инфо
    blessed.box({
      parent: settingsBox,
      bottom: 1,
      left: 'center',
      width: '90%',
      height: 3,
      content: '{center}Tab: Navigate | Space: Toggle | Enter: Edit/Submit | Esc: Close{/center}',
      tags: true,
      style: { fg: 'gray' }
    });

    // Обработчики
    applyButton.on('press', async () => {
      const newConfig: RouterConfig = {
        ip: ipInput.getValue(),
        username: usernameInput.getValue(),
        password: passwordInput.getValue(),
        timeout: 5000,
        useHttps: httpsCheckbox.checked
      };

      // Удаляем старый модуль
      if (this.routerEnabled) {
        const oldRouter = registry.get('RouterModule');
        if (oldRouter) {
          oldRouter.cleanup();
        }
      }

      // Создаем новый
      const newRouter = new RouterModule(newConfig);
      registry.register(newRouter);
      await newRouter.init();
      this.routerEnabled = true;

      // Обновляем UI
      this.routerBox.setLabel(' Router Control ');
      this.routerBox.style.border.fg = 'green';
      this.routerBox.setContent('Router reconnecting...\nPress R to explore router');

      settingsBox.destroy();
      this.deviceList.focus();
      this.screen.render();
    });

    disableButton.on('press', () => {
      if (this.routerEnabled) {
        const router = registry.get('RouterModule');
        if (router) {
          router.cleanup();
        }
        this.routerEnabled = false;
        this.routerBox.setLabel(' Router (Disabled) ');
        this.routerBox.style.border.fg = 'gray';
        this.routerBox.setContent('Router integration disabled\nPress C to configure');
      }

      settingsBox.destroy();
      this.deviceList.focus();
      this.screen.render();
    });

    cancelButton.on('press', () => {
      settingsBox.destroy();
      this.deviceList.focus();
      this.screen.render();
    });

    settingsBox.key(['escape'], () => {
      settingsBox.destroy();
      this.deviceList.focus();
      this.screen.render();
    });

    // Focus
    settingsBox.show();
    ipInput.focus();
    this.screen.render();
  }

  private async rebootRouter(): Promise<void> {
    if (!this.routerEnabled) return;

    const router = registry.get('RouterModule') as unknown as RouterModule;
    if (!router) return;

    // Confirmation dialog
    const confirmBox = blessed.question({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '50%',
      height: 7,
      border: { type: 'line' },
      style: { border: { fg: 'red' } },
      label: ' Confirm Router Reboot '
    });

    confirmBox.ask('Are you sure you want to reboot the router?', async (err: any, value: string) => {
      if (value && value.toLowerCase() === 'yes') {
        try {
          await router.reboot();
          this.routerBox.setContent('Router rebooting...\nConnection will be lost temporarily');
        } catch (error) {
          this.routerBox.setContent(`Reboot failed: ${(error as Error).message}`);
        }
      }
      this.screen.render();
    });
  }

  private async blockOnRouter(mac: string): Promise<void> {
    const scanner = registry.get('ScannerModule') as ScannerModule;
    const device = scanner.getDevice(mac);
    
    if (!device) return;
    
    const deviceName = device.customName || device.hostname || device.ip || mac;
    let blocked = false;

    // Метод 1: Попробовать через роутер
    if (this.routerEnabled) {
      const router = registry.get('RouterModule') as unknown as RouterModule;
      if (router) {
        try {
          this.showNotification(`Trying router block for ${deviceName}...`, 'yellow');
          this.screen.render();
          
          await router.blockDeviceOnRouter(mac);
          blocked = true;
          this.showNotification(`✓ Blocked via router: ${deviceName}`, 'green');
        } catch (error) {
          info(`[BLOCK] Router failed, trying ARP spoof...`, 'blockOnRouter', {});
        }
      }
    }

    // Метод 2: Если роутер не сработал - используем ARP спуфинг
    if (!blocked && device.ip) {
      try {
        this.showNotification(`Blocking via ARP spoof: ${deviceName}...`, 'yellow');
        this.screen.render();
        
        // Проверяем инструменты
        const tools = arpSpoofer.checkTools();
        if (!tools.available) {
          warn(`[ARP] No tools available. Install: ${tools.installCmd}`, 'blockOnRouter', {});
          this.showNotification(`⚠ Install tools: brew install arping`, 'yellow');
        }
        
        await arpSpoofer.blockDevice(mac, device.ip);
        blocked = true;
        this.showNotification(`✓ Blocked via ARP: ${deviceName}`, 'green');
      } catch (error) {
        const errMsg = (error as Error).message;
        log(error as Error, 'blockOnRouter.arpSpoof', { mac, deviceName });
        this.showNotification(`✗ ARP block failed: ${errMsg}`, 'red');
      }
    }

    // Обновляем UI
    if (blocked) {
      scanner.setBlocked(mac, true);
      this.devices = scanner.getDevices();
      this.updateDeviceList();
      this.updateDeviceStatus();
    }
    
    this.screen.render();
  }

  private async unblockOnRouter(mac: string): Promise<void> {
    const scanner = registry.get('ScannerModule') as ScannerModule;
    const device = scanner.getDevice(mac);
    
    if (!device) return;

    const deviceName = device.customName || device.hostname || device.ip || mac;

    this.showNotification(`Unblocking ${deviceName}...`, 'yellow');
    this.screen.render();

    // Разблокируем через ARP spoofer (если был заблокирован через него)
    if (arpSpoofer.isBlocked(mac)) {
      try {
        await arpSpoofer.unblockDevice(mac);
        info(`[UNBLOCK] ARP spoof stopped for ${mac}`, 'unblockOnRouter', {});
      } catch (error) {
        log(error as Error, 'unblockOnRouter.arpSpoof', { mac });
      }
    }

    // Также пробуем через роутер (если был заблокирован там)
    if (this.routerEnabled) {
      const router = registry.get('RouterModule') as unknown as RouterModule;
      if (router) {
        try {
          await router.unblockDeviceOnRouter(mac);
        } catch (error) {
          // Игнорируем ошибки роутера при разблокировке
        }
      }
    }

    // Обновляем статус
    scanner.setBlocked(mac, false);
    this.devices = scanner.getDevices();
    this.updateDeviceList();
    this.updateDeviceStatus();
    this.showNotification(`✓ Unblocked: ${deviceName}`, 'green');
    
    this.screen.render();
  }


  private async performInitialScan(): Promise<void> {
    try {
      await registry.runAll();
      
      // Если роутер подключен - загружаем устройства с него
      if (this.routerEnabled) {
        await this.loadRouterDevices();
      }
      
      this.updateUI();
    } catch (error) {
      log(error as Error, 'performInitialScan', {});
    }
  }

  /**
   * Загрузить устройства с роутера и добавить в сканер
   */
  private async loadRouterDevices(): Promise<void> {
    try {
      const router = registry.get('RouterModule') as unknown as RouterModule;
      if (!router) return;

      const routerDevices = await router.getConnectedDevices();
      if (routerDevices && routerDevices.length > 0) {
        const scanner = registry.get('ScannerModule') as ScannerModule;
        scanner.addRouterDevices(routerDevices);
      }
    } catch (error) {
      log(error as Error, 'loadRouterDevices', {});
    }
  }

  private startScanning(): void {
    this.scanInterval = setInterval(async () => {
      if (!this.isRunning) return;

      try {
        const scanner = registry.get('ScannerModule') as ScannerModule;
        await scanner.execute();
        this.updateUI();
      } catch (error) {
        log(error as Error, 'startScanning', {});
      }
    }, CONFIG.SCAN_INTERVAL_MS);
  }

  private routerDevicesSyncCounter = 0;
  private lastRouterDeviceCount = 0;

  private startUIUpdate(): void {
    this.updateInterval = setInterval(async () => {
      if (!this.isRunning) return;
      this.updateUI();
      
      // Update router stats if enabled
      if (this.routerEnabled) {
        this.updateRouterStats();
        
        // Синхронизировать устройства с роутера каждые 60 секунд (каждый 12й refresh)
        this.routerDevicesSyncCounter++;
        if (this.routerDevicesSyncCounter >= 12) {
          this.routerDevicesSyncCounter = 0;
          await this.loadRouterDevices();
        }
      }
      
      // Always update logs
      this.updateLogs();
    }, CONFIG.TUI_REFRESH_MS);
  }

  private updateUI(): void {
    try {
      const scanner = registry.get('ScannerModule') as ScannerModule;

      // Берем устройства из scanner - там уже правильный isBlocked
      const allDevices = scanner.getDevices();

      this.devices = allDevices;
      this.updateDeviceList();
      this.updateDeviceStatus();
      this.updateLogs(); // Always update logs
      
      this.screen.render();
    } catch (error) {
      log(error as Error, 'updateUI', {});
    }
  }

  private updateDeviceList(): void {
    const filtered = this.getFilteredDevices();
    const blockedCount = filtered.filter(d => d.isBlocked).length;
    
    const items = filtered.map(d => {
      const status = d.isOnline ? '{green-fg}●{/green-fg}' : '{red-fg}○{/red-fg}';
      // Статус блокировки
      const blocked = d.isBlocked ? '{red-bg}{white-fg}BLOCKED{/white-fg}{/red-bg}' : '{green-fg}OK{/green-fg}';
      // Приоритет: customName > hostname > IP
      const displayName = d.customName || d.hostname || d.ip;
      const name = displayName.substring(0, 16).padEnd(16);
      // Показываем звездочку если есть customName
      const customMark = d.customName ? '{yellow-fg}★{/yellow-fg}' : ' ';
      const macShort = d.mac.substring(0, 11) + '..';
      
      // Время последней активности
      const lastSeenSec = Math.floor((Date.now() - d.lastSeen) / 1000);
      let lastSeenStr: string;
      if (d.isOnline) {
        lastSeenStr = '{green-fg}now{/green-fg}';
      } else if (lastSeenSec < 60) {
        lastSeenStr = `${lastSeenSec}s`;
      } else if (lastSeenSec < 3600) {
        lastSeenStr = `${Math.floor(lastSeenSec/60)}m`;
      } else if (lastSeenSec < 86400) {
        lastSeenStr = `${Math.floor(lastSeenSec/3600)}h`;
      } else {
        const days = Math.floor(lastSeenSec/86400);
        lastSeenStr = days > 99 ? '{gray-fg}99d+{/gray-fg}' : `${days}d`;
      }
      const lastSeenPadded = lastSeenStr.padStart(4);
      
      return `${status} ${customMark}${name} ${macShort} ${lastSeenPadded} ${blocked}`;
    });

    this.deviceList.setItems(items);
    
    if (this.selectedDeviceIndex >= filtered.length) {
      this.selectedDeviceIndex = Math.max(0, filtered.length - 1);
      this.deviceList.select(this.selectedDeviceIndex);
    }
    
    const stats = this.calculateStats();
    this.deviceList.setLabel(
      ` Devices (${stats.online}/${stats.total}, ${blockedCount} blocked) `
    );
    
    // Принудительный рендер
    this.screen.render();
  }

  private updateDeviceStatus(): void {
    const device = this.getSelectedDevice();
    if (!device) {
      this.statusBox.setContent('{gray-fg}Select a device from the list{/gray-fg}');
      return;
    }

    const lastSeen = Math.floor((Date.now() - device.lastSeen) / 1000);
    const lastSeenStr = lastSeen < 60 ? `${lastSeen}s ago` : 
                        lastSeen < 3600 ? `${Math.floor(lastSeen/60)}m ago` :
                        lastSeen < 86400 ? `${Math.floor(lastSeen/3600)}h ago` :
                        `${Math.floor(lastSeen/86400)}d ago`;
    
    let content = '';
    // Показываем customName если есть
    if (device.customName) {
      content += `{bold}Name:{/bold} {yellow-fg}★ ${device.customName}{/yellow-fg}\n`;
    }
    // Показываем hostname от роутера
    if (device.hostname) {
      content += `{bold}Host:{/bold} ${device.hostname}\n`;
    }
    content += `{bold}IP:{/bold} ${device.ip}
{bold}MAC:{/bold} ${device.mac}
{bold}Status:{/bold} ${device.isOnline ? '{green-fg}Online{/green-fg}' : '{red-fg}Offline{/red-fg}'}
{bold}Blocked:{/bold} ${device.isBlocked ? '{red-fg}Yes{/red-fg}' : '{green-fg}No{/green-fg}'}
{bold}Last seen:{/bold} ${lastSeenStr}`;

    this.statusBox.setContent(content);
  }

  private updateRouterStats(): void {
    if (!this.routerEnabled) {
      this.routerBox.setContent('{red-fg}Not connected{/red-fg}\n\nClick [Router Settings] to connect');
      return;
    }

    const router = registry.get('RouterModule') as unknown as RouterModule;
    if (!router) return;

    const stats = router.getStats();
    
    const content = `{bold}Status:{/bold} ${stats.connected ? '{green-fg}Connected{/green-fg}' : '{red-fg}Disconnected{/red-fg}'}
{bold}WAN IP:{/bold} ${stats.wanIp || 'Loading...'}
{bold}Uptime:{/bold} ${stats.uptime ? this.formatUptime(stats.uptime) : 'Loading...'}
{bold}Devices:{/bold} ${stats.connectedDevices ?? 'Loading...'}

{dim}Last update: ${new Date().toLocaleTimeString()}{/dim}`;

    this.routerBox.setContent(content);
  }

  private updateLogs(): void {
    const logs = getLogs();
    const content = logs
      .slice(-15) // Show last 15 logs
      .map(l => {
        const level = l.level === 'error' ? '{red-fg}ERROR{/red-fg}' : 
                     l.level === 'warn' ? '{yellow-fg}WARN{/yellow-fg}' : 
                     '{green-fg}INFO{/green-fg}';
        const time = l.timestamp ? new Date(l.timestamp).toLocaleTimeString() : '';
        return `${level} ${time} ${l.f}: ${l.e}`;
      })
      .join('\n');
    
    this.logBox.setContent(content || '{gray-fg}Logs will appear here...{/gray-fg}');
    this.logBox.setScrollPerc(100); // Auto-scroll to bottom
  }

  /**
   * Copy all logs to clipboard
   */
  private async copyLogsToClipboard(): Promise<void> {
    try {
      const logs = getLogs();
      const logText = logs
        .map(l => {
          const time = l.timestamp ? new Date(l.timestamp).toISOString() : '';
          return `[${l.level.toUpperCase()}] ${time} ${l.f}: ${l.e}`;
        })
        .join('\n');

      // Записываем во временный файл и копируем оттуда (безопасно для спецсимволов)
      const tempFile = path.join(process.cwd(), '.wifi-tui-logs-temp.txt');
      fs.writeFileSync(tempFile, logText, 'utf-8');

      let command: string;
      if (process.platform === 'darwin') {
        command = `cat "${tempFile}" | pbcopy`;
      } else if (process.platform === 'linux') {
        command = `cat "${tempFile}" | xclip -selection clipboard 2>/dev/null || cat "${tempFile}" | xsel --clipboard`;
      } else if (process.platform === 'win32') {
        command = `type "${tempFile}" | clip`;
      } else {
        throw new Error('Unsupported platform for clipboard');
      }

      await execAsync(command);
      
      // Удаляем временный файл
      try { fs.unlinkSync(tempFile); } catch {}

      this.showNotification('Logs copied to clipboard!', 'green');
    } catch (error) {
      log(error as Error, 'copyLogsToClipboard', {});
      this.showNotification('Failed to copy logs: ' + (error as Error).message, 'red');
    }
  }

  /**
   * Export all logs to a file
   */
  private async exportLogsToFile(): Promise<void> {
    try {
      const logs = getLogs();
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
      const filename = `wifi-tui-logs-${timestamp}.txt`;
      const filepath = path.join(process.cwd(), filename);

      const logText = logs
        .map(l => {
          const time = l.timestamp ? new Date(l.timestamp).toISOString() : '';
          return `[${l.level.toUpperCase()}] ${time} ${l.f}: ${l.e}`;
        })
        .join('\n');

      fs.writeFileSync(filepath, logText, 'utf-8');

      // Show success message with filepath
      this.showNotification(`✓ Logs exported to: ${filename}`, 'green');
    } catch (error) {
      log(error as Error, 'exportLogsToFile', {});
      this.showNotification('✗ Failed to export logs: ' + (error as Error).message, 'red');
    }
  }

  /**
   * Show a temporary notification message
   */
  private showNotification(message: string, color: string): void {
    const notification = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: 'shrink',
      height: 'shrink',
      padding: 1,
      content: message,
      tags: true,
      border: { type: 'line' },
      style: {
        border: { fg: color },
        fg: color
      }
    });

    this.screen.render();

    setTimeout(() => {
      notification.destroy();
      this.screen.render();
    }, 3000);
  }

  private getSelectedDevice(): Device | undefined {
    const filtered = this.getFilteredDevices();
    // Используем выбор из blessed списка напрямую
    const listSelected = (this.deviceList as any).selected;
    const index = listSelected !== undefined ? listSelected : this.selectedDeviceIndex;
    return filtered[index];
  }

  private getFilteredDevices(): Device[] {
    // Сортировка: онлайн вверху, оффлайн внизу
    return [...this.devices].sort((a, b) => {
      if (a.isOnline && !b.isOnline) return -1;
      if (!a.isOnline && b.isOnline) return 1;
      // Внутри группы - по имени/IP
      const nameA = a.hostname || a.ip;
      const nameB = b.hostname || b.ip;
      return nameA.localeCompare(nameB);
    });
  }

  private calculateStats() {
    return {
      total: this.devices.length,
      online: this.devices.filter(d => d.isOnline).length,
      offline: this.devices.filter(d => !d.isOnline).length,
      blocked: this.devices.filter(d => d.isBlocked).length
    };
  }

  private formatUptime(seconds: number): string {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    if (days > 0) return `${days}d ${hours}h ${mins}m`;
    if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  }

  async renameSelectedDevice(): Promise<void> {
    const device = this.getSelectedDevice();
    if (!device) {
      this.showNotification('Select a device first', 'yellow');
      return;
    }

    // Создаем диалог ввода имени
    const inputBox = blessed.textbox({
      parent: this.screen,
      label: ` Rename: ${device.customName || device.hostname || device.ip} `,
      top: 'center',
      left: 'center',
      width: 50,
      height: 5,
      border: { type: 'line' },
      style: {
        fg: 'white',
        bg: 'black',
        border: { fg: 'yellow' },
        focus: { fg: 'white', bg: 'blue' }
      },
      inputOnFocus: true,
      mouse: true,
      keys: true
    });

    // Устанавливаем текущее имя
    inputBox.setValue(device.customName || '');

    inputBox.on('submit', (value: string) => {
      const scanner = registry.get('ScannerModule') as ScannerModule;
      const newName = value.trim();
      
      if (scanner.renameDevice(device.mac, newName)) {
        this.showNotification(newName ? `Renamed to: ${newName}` : 'Name cleared', 'green');
      }
      
      inputBox.destroy();
      this.updateUI();
      this.screen.render();
    });

    inputBox.on('cancel', () => {
      inputBox.destroy();
      this.screen.render();
    });

    inputBox.key(['escape'], () => {
      inputBox.destroy();
      this.screen.render();
    });

    inputBox.focus();
    this.screen.render();
  }

  async blockDevice(deviceId: string): Promise<void> {
    try {
      const scanner = registry.get('ScannerModule') as ScannerModule;
      const devices = registry.get('DevicesModule') as DevicesModule;

      const device = scanner.getDevice(deviceId);
      if (!device) {
        throw new Error(`Device ${deviceId} not found`);
      }

      await devices.blockDevice(device);
      this.updateUI();
    } catch (error) {
      log(error as Error, 'blockDevice', { deviceId });
    }
  }

  async unblockDevice(deviceId: string): Promise<void> {
    try {
      const scanner = registry.get('ScannerModule') as ScannerModule;
      const devices = registry.get('DevicesModule') as DevicesModule;

      const device = scanner.getDevice(deviceId);
      if (!device) {
        throw new Error(`Device ${deviceId} not found`);
      }

      await devices.unblockDevice(device);
      this.updateUI();
    } catch (error) {
      log(error as Error, 'unblockDevice', { deviceId });
    }
  }

  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.scanInterval) {
      clearInterval(this.scanInterval);
    }

    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }

    // Очищаем ARP spoofer - разблокируем все устройства
    try {
      arpSpoofer.cleanup();
    } catch (e) {
      // Ignore cleanup errors
    }

    if (this.screen) {
      this.screen.destroy();
    }

    registry.cleanupAll();
  }
}

// Main application
const app = new UnifiedWifiTUI();

process.on('SIGINT', async () => {
  await app.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await app.stop();
  process.exit(0);
});

async function main() {
  try {
    await app.start();
  } catch (error) {
    log(error as Error, 'main', {});
    console.error('Failed to start Unified WiFi TUI:', (error as Error).message);
    process.exit(1);
  }
}

main();

export { UnifiedWifiTUI, app };
