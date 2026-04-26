import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { resetAllStores } from './helpers/resetStores';

const createUnexpectedFetchError = () =>
  new Error('Unexpected fetch call in test. Mock the request explicitly.');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  resetAllStores();
  window.localStorage.clear();
  vi.mocked(globalThis.fetch).mockImplementation(async () => {
    throw createUnexpectedFetchError();
  });
});
