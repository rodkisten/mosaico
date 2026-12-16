import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRelayUsers } from '../src/relay-users.ts';

const user = (id = '123', handle = 'fixture') => ({
  content: {
    itemContent: {
      user_results: {
        result: {
          __typename: 'User',
          rest_id: id,
          core: {
            screen_name: handle,
            name: 'Fixture User',
          },
        },
      },
    },
  },
});

const cursor = {
  content: {
    cursor_type: 'Bottom',
    value: 'next-page',
  },
};

const page = (entries, kind = 'members', extra = []) => ({
  data: {
    list_by_rest_id_v2: {
      [kind + '_timeline']: {
        timeline: {
          instructions: [{ entries }, ...extra],
        },
      },
    },
  },
});

test('parses numeric member identity', () => {
  const result = parseRelayUsers(page([user()]), '100', 'members');
  assert.equal(result.members.length, 1);
  assert.equal(result.members[0].userId, '123');
  assert.equal(result.members[0].listId, '100');
  assert.equal(result.members[0].handle, 'fixture');
});

test('deduplicates members by identity', () => {
  const result = parseRelayUsers(
    page([user(), user()]), '100', 'members'
  );
  assert.equal(result.members.length, 1);
});

test('rejects invalid numeric identities', () => {
  const result = parseRelayUsers(
    page([user('invalid')]), '100', 'members'
  );
  assert.equal(result.members.length, 0);
});

test('rejects invalid handles', () => {
  const result = parseRelayUsers(
    page([user('123', 'invalid handle')]), '100', 'members'
  );
  assert.equal(result.members.length, 0);
});

test('extracts bottom cursor', () => {
  const result = parseRelayUsers(
    page([user(), cursor]), '100', 'members'
  );
  assert.equal(result.cursor, 'next-page');
});

test('respects bottom termination', () => {
  const result = parseRelayUsers(
    page([cursor], 'members', [{
      __typename: 'TimelineTerminateTimeline',
      direction: 'Bottom',
    }]), '100', 'members'
  );
  assert.equal(result.terminated, true);
  assert.equal(result.cursor, undefined);
});

test('parses subscribers independently', () => {
  const result = parseRelayUsers(
    page([user()], 'subscribers'), '100', 'subscribers'
  );
  assert.equal(result.members.length, 1);
});

test('rejects malformed timeline', () => {
  assert.throws(() => parseRelayUsers({}, '100', 'members'));
});
