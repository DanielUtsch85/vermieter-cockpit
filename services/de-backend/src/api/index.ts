/**
 * API layer: HTTP controllers, DTOs, serialization under /api/v1.
 */
export { createApp } from './app.js';
export type { AppCommands, AppDependencies } from './app.js';
export { createRateLimiter } from './rate-limit.js';
export type { LimitMode, RateLimiter, RateLimitSettings } from './rate-limit.js';
export { processLine } from './request-log.js';
export type { RequestLogOptions } from './request-log.js';
