import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avatarUrl, defaultAvatar } from '../../../src/lib/avatar.ts';

const manager = 'https://manager.example';
const bot = { id: 2, grade: 'SYSTEM' };
const user = { id: 17, grade: 'Моддер' };

test('only SYSTEM uses the bot portrait when no avatar is set', () => {
  assert.equal(avatarUrl({ ...bot, avatar_url: '' }, manager), '/assets/images/avatar-bot.svg');
  assert.equal(avatarUrl({ ...user, avatar_url: '' }, manager), '/assets/images/avatar-user.svg');
  assert.equal(defaultAvatar('system'), defaultAvatar());
  assert.equal(avatarUrl(null, manager), defaultAvatar());
});

test('both grades keep their own local or external avatar', () => {
  for (const profile of [bot, user]) {
    const external = 'https://images.example/photo.png';
    assert.equal(avatarUrl({ ...profile, avatar_url: external }, manager), external);
    assert.equal(
      avatarUrl({ ...profile, avatar_url: 'local.webp' }, manager),
      `${manager}/profiles/${profile.id}/avatar`,
    );
  }
});

test('search results without an avatar field try the actual profile image first', () => {
  assert.equal(avatarUrl(bot, manager), `${manager}/profiles/2/avatar`);
  assert.equal(avatarUrl(user, manager), `${manager}/profiles/17/avatar`);
});
