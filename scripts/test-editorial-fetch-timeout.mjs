import assert from 'node:assert/strict';
import { withEditorialFetchTimeout } from '../lib/editorial-fetch-timeout.ts';

let slowSignal;
await assert.rejects(
  withEditorialFetchTimeout((signal) => {
    slowSignal = signal;
    return new Promise((resolve) => setTimeout(() => resolve('late response'), 80));
  }, 20),
  /Backend editorial tidak memberi respons dalam 1 saat\./,
);
assert.equal(slowSignal.aborted, true, 'slow backend request is aborted at the deadline');

let hangingSignal;
await assert.rejects(
  withEditorialFetchTimeout((signal) => {
    hangingSignal = signal;
    return new Promise((_resolve, reject) => {
      const rejectOnAbort = () => reject(signal.reason);
      if (signal.aborted) rejectOnAbort();
      else signal.addEventListener('abort', rejectOnAbort, { once: true });
    });
  }, 20),
  /Backend editorial tidak memberi respons dalam 1 saat\./,
);
assert.equal(hangingSignal.aborted, true, 'a backend that never responds is aborted at the deadline');

console.log('PASS: slow startup request is aborted at its timeout');
console.log('PASS: never-responding startup request is aborted at its timeout');
