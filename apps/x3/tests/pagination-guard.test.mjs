import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRelayUsers } from '../src/relay-users.ts';

const page = (instructions) => ({
  data: {
    list_by_rest_id_v2: {
      members_timeline: {
        timeline: { instructions },
      },
    },
  },
});

test('missing cursor does not imply termination', () => {
  const result = parseRelayUsers(page([{ entries: [] }]), '100');

  assert.equal(result.terminated, false);
  assert.equal(result.cursor, undefined);
});

test('explicit empty terminal page is valid', () => {
  const result = parseRelayUsers(
    page([
      {
        __typename: 'TimelineTerminateTimeline',
        direction: 'Bottom',
      },
    ]),
    '100',
  );

  assert.equal(result.terminated, true);
  assert.equal(result.members.length, 0);
});

test('top termination does not imply bottom termination', () => {
  const result = parseRelayUsers(
    page([
      {
        __typename: 'TimelineTerminateTimeline',
        direction: 'Top',
      },
    ]),
    '100',
  );

  assert.equal(result.terminated, false);
});
