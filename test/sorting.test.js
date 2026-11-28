import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSort } from '../src/domain/sorting.js';

test('sorts numbers ascending by default', () => {
  assert.deepEqual(mergeSort([3, 1, 2]), [1, 2, 3]);
});

test('handles empty and single item lists', () => {
  assert.deepEqual(mergeSort([]), []);
  assert.deepEqual(mergeSort([5]), [5]);
});

test('does not change the original array', () => {
  const input = [3, 1, 2];
  mergeSort(input);
  assert.deepEqual(input, [3, 1, 2]);
});

test('is stable: equal items keep their original order', () => {
  const input = [{ n: 1, t: 'a' }, { n: 0, t: 'x' }, { n: 1, t: 'b' }, { n: 1, t: 'c' }];
  const out = mergeSort(input, (p, q) => p.n - q.n);
  assert.deepEqual(out.map((o) => o.t), ['x', 'a', 'b', 'c']);
});

test('gives the same result as the built in sort on random data', () => {
  const data = Array.from({ length: 500 }, () => Math.floor(Math.random() * 100));
  const expected = [...data].sort((a, b) => a - b);
  assert.deepEqual(mergeSort(data, (a, b) => a - b), expected);
});
