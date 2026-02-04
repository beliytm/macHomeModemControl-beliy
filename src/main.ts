import { registry } from './core/registry';
import { ScannerModule } from './modules/scanner/module';
import { DevicesModule } from './modules/devices/module';
import { TUIModule } from './modules/tui/module';
import { log } from './utils/logger';
import { CONFIG } from './shared/config';
import { Device } from './shared/types';

class WifiTUI {
  private isRunning = false;
  private scanInterval?: NodeJS.Timeout;
  private updateInterval?: NodeJS.Timeout;

  async start(): Promise<void> {
    try {
      registry.register(new ScannerModule());
      registry.register(new DevicesModule());
      registry.register(new TUIModule());

      await registry.initAll();

      const tui = registry.get('TUIModule') as TUIModule;
      
      tui.setBlockCallback(async (deviceId: string) => {
        await this.blockDevice(deviceId);
      });

      tui.setUnblockCallback(async (deviceId: string) => {
        await this.unblockDevice(deviceId);
      });

      this.isRunning = true;
      this.startScanning();
      this.startUIUpdate();

      await this.performInitialScan();

    } catch (error) {
      log(error as Error, 'await registry.initAll()', {});
      throw error;
    }
  }

  private async performInitialScan(): Promise<void> {
    try {
      await registry.runAll();
      this.updateUI();
    } catch (error) {
      log(error as Error, 'await registry.runAll()', {});
    }
  }

  private startScanning(): void {
    this.scanInterval = setInterval(async () => {
      if (!this.isRunning) return;

      try {
        const scanner = registry.get('ScannerModule') as ScannerModule;
        await scanner.execute();
      } catch (error) {
        log(error as Error, 'await scanner.execute()', {});
      }
    }, CONFIG.SCAN_INTERVAL_MS);
  }

  private startUIUpdate(): void {
    this.updateInterval = setInterval(() => {
      if (!this.isRunning) return;
      this.updateUI();
    }, CONFIG.TUI_REFRESH_MS);
  }

  private updateUI(): void {
    try {
      const scanner = registry.get('ScannerModule') as ScannerModule;
      const devices = registry.get('DevicesModule') as DevicesModule;
      const tui = registry.get('TUIModule') as TUIModule;

      const allDevices = scanner.getDevices();
      
      allDevices.forEach(device => {
        device.isBlocked = devices.isBlocked(device.id);
      });

      const stats = this.calculateStats(allDevices);
      
      tui.updateDevices(allDevices);
      tui.updateGlobalStatus(stats);
      tui.render();
    } catch (error) {
      log(error as Error, 'this.updateUI()', {});
    }
  }

  private calculateStats(devices: Device[]) {
    return {
      total: devices.length,
      online: devices.filter(d => d.isOnline).length,
      offline: devices.filter(d => !d.isOnline).length,
      blocked: devices.filter(d => d.isBlocked).length
    };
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
      log(error as Error, 'await devices.blockDevice()', { deviceId });
      throw error;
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
      log(error as Error, 'await devices.unblockDevice()', { deviceId });
      throw error;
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

    registry.cleanupAll();
  }
}

const app = new WifiTUI();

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
    log(error as Error, 'await app.start()', {});
    console.error('Failed to start WiFi TUI:', (error as Error).message);
    process.exit(1);
  }
}

main();

export { WifiTUI, app };
