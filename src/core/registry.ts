import { Module } from './base';
import { ModuleResult } from '../shared/types';
import { log } from '../utils/logger';

class ModuleRegistry {
  private modules: Map<string, Module> = new Map();
  private initialized: Set<string> = new Set();

  register(module: Module): void {
    const name = module.getName();
    if (this.modules.has(name)) {
      throw new Error(`Module ${name} already registered`);
    }
    this.detectCircularDeps(module);
    this.modules.set(name, module);
  }

  get(name: string): Module | undefined {
    return this.modules.get(name);
  }

  async initAll(): Promise<void> {
    const order = this.resolveDependencies();
    for (const name of order) {
      // Пропускаем уже инициализированные модули
      if (this.initialized.has(name)) continue;
      
      const module = this.modules.get(name)!;
      try {
        await module.init();
        this.initialized.add(name);
      } catch (error) {
        log(error as Error, 'await module.init()', { module: name });
      }
    }
  }

  /**
   * Отметить модуль как инициализированный (для модулей которые инициализируются вручную)
   */
  markInitialized(name: string): void {
    this.initialized.add(name);
  }

  async runAll(): Promise<Map<string, ModuleResult>> {
    const results = new Map();
    for (const [name, module] of this.modules) {
      if (this.initialized.has(name)) {
        results.set(name, await module.execute());
      }
    }
    return results;
  }

  cleanupAll(): void {
    const order = [...this.modules.keys()].reverse();
    for (const name of order) {
      this.modules.get(name)?.cleanup();
    }
  }

  private resolveDependencies(): string[] {
    const visited = new Set<string>();
    const order: string[] = [];
    
    const visit = (name: string) => {
      if (visited.has(name)) return;
      visited.add(name);
      const module = this.modules.get(name);
      if (module) {
        for (const dep of module.getDependencies()) {
          visit(dep);
        }
        order.push(name);
      }
    };
    
    for (const name of this.modules.keys()) {
      visit(name);
    }
    return order;
  }

  private detectCircularDeps(module: Module): void {
    const visited = new Set<string>();
    const check = (name: string, path: string[]): void => {
      if (path.includes(name)) {
        throw new Error(`Circular dependency: ${path.join(' -> ')} -> ${name}`);
      }
      if (visited.has(name)) return;
      visited.add(name);
      const mod = this.modules.get(name);
      if (mod) {
        for (const dep of mod.getDependencies()) {
          check(dep, [...path, name]);
        }
      }
    };
    check(module.getName(), []);
  }
}

export const registry = new ModuleRegistry();
