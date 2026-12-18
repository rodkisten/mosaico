import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRelayLists } from '../src/relay-lists.ts';

const item = (id, owner) => ({
  item: {
    itemContent: {
      list: {
        rest_id: id,
        name: `List ${id}`,
        owner_results: {
          result: {
            rest_id: owner,
            core: { screen_name: 'fixture' },
          },
        },
      },
    },
  },
});

const page = (...instructions) => ({
  data: {
    viewer_v2: {
      list_management_timeline: {
        timeline: { instructions },
      },
    },
  },
});

test('parses Relay module items', () => {
  const result = parseRelayLists(
    page({
      module_items: [item('100', '10')],
    }),
    '10',
  );

  assert.equal(result.lists.length, 1);
  assert.equal(result.lists[0].ownership, 'owned');
});

test('deduplicates lists', () => {
  const result = parseRelayLists(
    page({
      module_items: [item('100', '10'), item('100', '10')],
    }),
    '10',
  );

  assert.equal(result.lists.length, 1);
});

test('distinguishes external ownership', () => {
  const result = parseRelayLists(
    page({
      module_items: [item('100', '20')],
    }),
    '10',
  );

  assert.equal(result.lists[0].ownership, 'external');
});

test('preserves unknown ownership', () => {
  const result = parseRelayLists(
    page({
      module_items: [item('100', undefined)],
    }),
    '10',
  );

  assert.equal(result.lists[0].ownership, 'unknown');
});

const cursor = {
  entries: [
    {
      content: {
        cursor_type: 'Bottom',
        value: 'next-page',
      },
    },
  ],
};

test('extracts Relay cursor', () => {
  assert.equal(parseRelayLists(page(cursor), '10').cursor, 'next-page');
});

test('respects timeline termination', () => {
  const result = parseRelayLists(
    page(cursor, {
      __typename: 'TimelineTerminateTimeline',
      direction: 'Bottom',
    }),
    '10',
  );

  assert.equal(result.terminated, true);
  assert.equal(result.cursor, undefined);
});

test('rejects invalid response', () => {
  assert.throws(() => parseRelayLists({}, '10'));
});
