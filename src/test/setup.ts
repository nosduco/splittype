import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(() => cleanup());

// Tests use frozen fixtures; any network request is a bug in the test.
globalThis.fetch = () => Promise.reject(new Error('Tests must not use the network'));
