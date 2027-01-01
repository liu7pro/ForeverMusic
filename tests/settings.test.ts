import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  getSettings,
  resetSettings,
  sanitizeSettings,
  subscribeSettings,
  updateSettings,
} from '../src/renderer/src/store/settings';

test('sanitizeSettings：缺失字段回退默认值', () => {
  assert.deepEqual(sanitizeSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings('not-an-object'), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeSettings({}), DEFAULT_SETTINGS);
});

test('sanitizeSettings：类型与枚举校验、数值夹取与取整', () => {
  const sanitized = sanitizeSettings({
    quality: 'ultra',
    defaultVolume: 3.2,
    defaultRepeatMode: 'loop',
    autoPlayOnStart: 'yes',
    showTranslation: false,
    showRomaji: 0,
    lyricFontSize: 'huge',
    lyricFollow: false,
    lyricClickSeek: false,
    lyricOffsetMs: 1234,
    reduceMotion: true,
    autoCacheAudio: false,
    downloadQuality: 'lossless',
    closeToTray: false,
    hotkeysEnabled: false,
    seekStepSeconds: 7,
  });
  assert.equal(sanitized.quality, DEFAULT_SETTINGS.quality);
  assert.equal(sanitized.defaultVolume, 1);
  assert.equal(sanitized.defaultRepeatMode, DEFAULT_SETTINGS.defaultRepeatMode);
  assert.equal(sanitized.autoPlayOnStart, DEFAULT_SETTINGS.autoPlayOnStart);
  assert.equal(sanitized.showTranslation, false);
  assert.equal(sanitized.showRomaji, DEFAULT_SETTINGS.showRomaji);
  assert.equal(sanitized.lyricFontSize, DEFAULT_SETTINGS.lyricFontSize);
  assert.equal(sanitized.lyricFollow, false);
  assert.equal(sanitized.lyricClickSeek, false);
  assert.equal(sanitized.lyricOffsetMs, 1000);
  assert.equal(sanitized.reduceMotion, true);
  assert.equal(sanitized.autoCacheAudio, false);
  assert.equal(sanitized.downloadQuality, 'lossless');
  assert.equal(sanitized.closeToTray, false);
  assert.equal(sanitized.hotkeysEnabled, false);
  assert.equal(sanitized.seekStepSeconds, 5);

  const negative = sanitizeSettings({ defaultVolume: -2, lyricOffsetMs: -1234, seekStepSeconds: 10 });
  assert.equal(negative.defaultVolume, 0);
  assert.equal(negative.lyricOffsetMs, -1000);
  assert.equal(negative.seekStepSeconds, 10);

  const rounded = sanitizeSettings({ lyricOffsetMs: 123, defaultVolume: 0.356 });
  assert.equal(rounded.lyricOffsetMs, 120);
  assert.ok(Math.abs(rounded.defaultVolume - 0.356) < 1e-9);
});

test('updateSettings：合并、通知订阅者，无变化时不触发通知；resetSettings 恢复默认', () => {
  resetSettings();
  let notifications = 0;
  const unsubscribe = subscribeSettings(() => {
    notifications += 1;
  });
  try {
    const next = updateSettings({ quality: 'lossless', defaultVolume: 0.4, lyricOffsetMs: 250 });
    assert.equal(next.quality, 'lossless');
    assert.equal(next.defaultVolume, 0.4);
    assert.equal(next.lyricOffsetMs, 250);
    assert.equal(getSettings().quality, 'lossless');
    assert.equal(notifications, 1);

    // 只改动传入字段，其余字段保持
    updateSettings({ quality: 'lossless', defaultVolume: 0.4, lyricOffsetMs: 260 });
    assert.equal(getSettings().lyricOffsetMs, 260);
    assert.equal(notifications, 2);

    const same = updateSettings({ quality: 'lossless' });
    assert.equal(same, getSettings());
    assert.equal(notifications, 2);

    // 越界字段经过校验后写入
    updateSettings({ defaultVolume: 5, lyricOffsetMs: 9999, seekStepSeconds: 15 });
    assert.equal(getSettings().defaultVolume, 1);
    assert.equal(getSettings().lyricOffsetMs, 1000);
    assert.equal(getSettings().seekStepSeconds, 15);

    resetSettings();
    assert.deepEqual(getSettings(), DEFAULT_SETTINGS);
  } finally {
    unsubscribe();
  }
  // 取消订阅后不再通知
  const before = notifications;
  resetSettings();
  assert.equal(notifications, before);
});
