export type LogLevel = 'error' | 'warn' | 'info';

export interface LogEntry {
  f: string;
  e: string;
  c: string;
  ctx?: string;
  timestamp: number;
  level: LogLevel;
}

interface LogVars {
  [key: string]: unknown;
}

type LogSubscriber = (logs: LogEntry[]) => void;

const logEntries: LogEntry[] = [];
const subscribers: Set<LogSubscriber> = new Set();
const MAX_LOG_ENTRIES = 100;

function notifySubscribers(): void {
  subscribers.forEach(callback => callback([...logEntries]));
}

export function subscribeToLogs(callback: LogSubscriber): () => void {
  subscribers.add(callback);
  return () => subscribers.delete(callback);
}

export function log(error: Error, code: string, variables: LogVars = {}, level: LogLevel = 'error'): LogEntry {
  const stackLine = error.stack?.split('\n')[1] || '';
  const match = stackLine.match(/(?:at\s+)?(?:\S+\s+)?\(?([^:]+):(\d+)(?::\d+)?\)?/);
  
  const file = match ? (match[1].split('/').pop() || 'unknown') : 'unknown';
  const line = match ? match[2] : '0';

  const problematicEntries = Object.entries(variables).filter(([, v]) => {
    if (v === null) return true;
    if (v === undefined) return true;
    if (typeof v === 'number' && isNaN(v)) return true;
    if (Array.isArray(v) && v.length === 0) return true;
    if (v instanceof Promise) return true;
    return false;
  });

  const ctx = problematicEntries
    .map(([k, v]) => {
      if (v === null) return `${k}=null`;
      if (v === undefined) return `${k}=undefined`;
      if (typeof v === 'number' && isNaN(v)) return `${k}=NaN`;
      if (Array.isArray(v) && v.length === 0) return `${k}=[]`;
      if (v instanceof Promise) return `${k}=Promise{pending}`;
      return `${k}=${JSON.stringify(v)}`;
    })
    .join(',');

  const entry: LogEntry = {
    f: `${file}:${line}`,
    e: error.message,
    c: code,
    timestamp: Date.now(),
    level,
    ...(ctx && { ctx })
  };

  logEntries.push(entry);
  if (logEntries.length > MAX_LOG_ENTRIES) logEntries.shift();

  notifySubscribers();

  return entry;
}

export function warn(message: string, code: string, variables: LogVars = {}): LogEntry {
  const error = new Error(message);
  return log(error, code, variables, 'warn');
}

export function info(message: string, code: string, variables: LogVars = {}): LogEntry {
  const error = new Error(message);
  return log(error, code, variables, 'info');
}

export function getLogs(): LogEntry[] {
  return [...logEntries];
}

export function clearLogs(): void {
  logEntries.length = 0;
  notifySubscribers();
}

export function exportLogs(): string {
  return logEntries.map(e => JSON.stringify({ f: e.f, e: e.e, c: e.c, ctx: e.ctx })).join('\n');
}
