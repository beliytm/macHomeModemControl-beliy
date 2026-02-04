import { ModuleResult } from '../shared/types';

export interface Module {
  getName(): string;
  init(): Promise<void>;
  execute(): Promise<ModuleResult>;
  cleanup(): void;
  getDependencies(): string[];
}

export abstract class BaseModule implements Module {
  protected config: any = null;

  abstract getName(): string;
  abstract init(): Promise<void>;
  abstract execute(): Promise<ModuleResult>;
  
  getDependencies(): string[] {
    return [];
  }

  cleanup(): void {
    this.config = null;
  }
}
