/**
 * Logging policy: logs only when NODE_ENV=development. In production the app writes nothing
 * about requests, users or text; the only output is a few fixed startup/crash sentences.
 */

type LoggerModule = typeof import('../../src/utils/logger');

function loadLogger(nodeEnv: string): LoggerModule {
  jest.resetModules();
  jest.doMock('../../src/config/env', () => ({ env: { NODE_ENV: nodeEnv, NEW_RELIC_APP_NAME: 'test' } }));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../../src/utils/logger');
}

describe('logger policy', () => {
  let out: jest.SpyInstance;
  let err: jest.SpyInstance;

  beforeEach(() => {
    out = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    err = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    out.mockRestore();
    err.mockRestore();
    jest.dontMock('../../src/config/env');
  });

  const written = () => [...out.mock.calls, ...err.mock.calls].map(c => String(c[0])).join('');

  /** How many log entries the logger handed to its console transport. */
  function entriesWritten(logger: LoggerModule['default'], emit: () => void): number {
    const spy = jest.spyOn(logger.transports[0], 'log').mockImplementation(() => undefined);
    emit();
    const n = spy.mock.calls.length;
    spy.mockRestore();
    return n;
  }

  it('development: the logger is on and passes entries to the console', () => {
    const { default: logger } = loadLogger('development');
    expect(logger.silent).toBe(false);
    expect(entriesWritten(logger, () => logger.info('AI grammar chain answered', { model: 'x' }))).toBe(1);
  });

  it('production: the logger is off; nothing reaches the console at any level', () => {
    const { default: logger } = loadLogger('production');
    expect(logger.silent).toBe(true);
    const n = entriesWritten(logger, () => {
      logger.debug('debug text: my private sentence');
      logger.info('info text: my private sentence');
      logger.warn('warn text: my private sentence');
      logger.error('error text: my private sentence', { text: 'my private sentence' });
    });
    expect(n).toBe(0);
    expect(written()).toBe('');
  });

  it('test: also silent', () => {
    const { default: logger } = loadLogger('test');
    expect(entriesWritten(logger, () => logger.error('anything'))).toBe(0);
  });

  describe('lifecycleLog (the only production output)', () => {
    it('prints the fixed sentence in production, warnings and errors on stderr', () => {
      const { lifecycleLog } = loadLogger('production');
      lifecycleLog('Configuration ready');
      lifecycleLog('Cache initialization failed', 'warn');
      expect(String(out.mock.calls[0][0])).toBe('INFO Configuration ready\n');
      expect(String(err.mock.calls[0][0])).toBe('WARN Cache initialization failed\n');
    });

    it('the lines the deploy pipeline looks for are exactly what is printed', () => {
      const { lifecycleLog } = loadLogger('production');
      lifecycleLog('Configuration ready');
      lifecycleLog('AI Provider ready');
      lifecycleLog('Cache ready');
      lifecycleLog('Cache initialization failed', 'warn');
      const all = written();
      // .github/scripts/heroku.sh boot-test greps for these:
      expect(all).toMatch(/Configuration ready/);
      expect(all).toMatch(/Cache (ready|initialization failed)/);
      expect(all).toMatch(/initialization failed/);
    });

    it('prints nothing in development (the logger already does) or in tests', () => {
      loadLogger('development').lifecycleLog('Configuration ready');
      loadLogger('test').lifecycleLog('Configuration ready');
      expect(written()).not.toContain('INFO Configuration ready');
    });
  });
});
