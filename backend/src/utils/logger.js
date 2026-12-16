const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const configured = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;

function write(level, message, meta) {
  if (LEVELS[level] > configured) return;
  const line = {
    time: new Date().toISOString(),
    level,
    message,
    ...(meta && typeof meta === 'object' ? meta : meta ? { detail: meta } : {}),
  };
  const output = JSON.stringify(line);
  if (level === 'error') console.error(output);
  else if (level === 'warn') console.warn(output);
  else console.log(output);
}

export const logger = {
  error: (message, meta) => write('error', message, meta),
  warn: (message, meta) => write('warn', message, meta),
  info: (message, meta) => write('info', message, meta),
  debug: (message, meta) => write('debug', message, meta),
};
