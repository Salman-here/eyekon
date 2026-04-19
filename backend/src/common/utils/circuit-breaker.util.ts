import CircuitBreaker from 'opossum';

export interface CircuitBreakerOptions {
  timeout?: number; // Request timeout in ms
  errorThresholdPercentage?: number; // Error percentage to open circuit
  resetTimeout?: number; // Time before attempting to close circuit
  rollingCountTimeout?: number; // Time window for error calculation
  rollingCountBuckets?: number; // Number of buckets in rolling window
  name?: string; // Circuit breaker name for logging
}

/**
 * Create a circuit breaker for a function
 */
export function createCircuitBreaker<T extends (...args: any[]) => Promise<any>>(
  fn: T,
  options: CircuitBreakerOptions = {},
): CircuitBreaker<Parameters<T>, ReturnType<T>> {
  const defaultOptions = {
    timeout: 30000, // 30 seconds
    errorThresholdPercentage: 50, // 50% error rate
    resetTimeout: 30000, // 30 seconds
    rollingCountTimeout: 10000, // 10 seconds
    rollingCountBuckets: 10,
    name: 'circuit-breaker',
  };

  const breakerOptions = { ...defaultOptions, ...options };

  const breaker = new CircuitBreaker(fn, breakerOptions);

  // Event listeners for monitoring
  breaker.on('open', () => {
    console.warn(`Circuit breaker [${breakerOptions.name}] opened`);
  });

  breaker.on('halfOpen', () => {
    console.info(`Circuit breaker [${breakerOptions.name}] half-open`);
  });

  breaker.on('close', () => {
    console.info(`Circuit breaker [${breakerOptions.name}] closed`);
  });

  breaker.on('timeout', () => {
    console.warn(`Circuit breaker [${breakerOptions.name}] timeout`);
  });

  breaker.on('reject', () => {
    console.warn(`Circuit breaker [${breakerOptions.name}] rejected request`);
  });

  breaker.on('fallback', (result) => {
    console.info(`Circuit breaker [${breakerOptions.name}] fallback executed`);
  });

  return breaker;
}

/**
 * Circuit breaker stats interface
 */
export interface CircuitBreakerStats {
  name: string;
  state: 'open' | 'closed' | 'halfOpen';
  stats: {
    fires: number;
    successes: number;
    failures: number;
    rejects: number;
    timeouts: number;
    fallbacks: number;
    latencyMean: number;
  };
}

/**
 * Get circuit breaker statistics
 */
export function getCircuitBreakerStats(
  breaker: CircuitBreaker<any, any>,
  name: string,
): CircuitBreakerStats {
  const stats = breaker.stats;
  
  return {
    name,
    state: breaker.opened ? 'open' : breaker.halfOpen ? 'halfOpen' : 'closed',
    stats: {
      fires: stats.fires,
      successes: stats.successes,
      failures: stats.failures,
      rejects: stats.rejects,
      timeouts: stats.timeouts,
      fallbacks: stats.fallbacks,
      latencyMean: stats.latencyMean,
    },
  };
}
