import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createImageTranslationRunner } from '../js/image-translator.js';

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('M3: image translation race condition protection', () => {
  it('translates the newly selected photo immediately and discards stale result from the old photo when old resolves first', async () => {
    const runner = createImageTranslationRunner();
    const photoA = createDeferred();
    const photoB = createDeferred();
    const rendered = [];
    const busyStates = [];

    const runA = runner.run(() => photoA.promise, {
      force: true,
      onBusyChange: (b) => busyStates.push(b),
      onSuccess: (res) => rendered.push(res),
    });

    assert.equal(runner.isBusy, true);

    const runB = runner.run(() => photoB.promise, {
      force: true,
      onBusyChange: (b) => busyStates.push(b),
      onSuccess: (res) => rendered.push(res),
    });

    // Old photo resolves while new photo is still translating
    photoA.resolve({ summary: 'old-menu-A' });
    const outcomeA = await runA;

    assert.equal(outcomeA.stale, true);
    assert.deepEqual(rendered, []);
    // Must stay busy because photo B is still in flight
    assert.equal(runner.isBusy, true);

    // New photo resolves
    photoB.resolve({ summary: 'new-menu-B' });
    const outcomeB = await runB;

    assert.equal(outcomeB.stale, false);
    assert.deepEqual(rendered, [{ summary: 'new-menu-B' }]);
    assert.equal(runner.isBusy, false);
    assert.equal(busyStates[busyStates.length - 1], false);
  });

  it('does not overwrite newer photo result when older photo resolves later', async () => {
    const runner = createImageTranslationRunner();
    const photoA = createDeferred();
    const photoB = createDeferred();
    const rendered = [];

    const runA = runner.run(() => photoA.promise, {
      force: true,
      onSuccess: (res) => rendered.push(res),
    });
    const runB = runner.run(() => photoB.promise, {
      force: true,
      onSuccess: (res) => rendered.push(res),
    });

    // New photo resolves FIRST
    photoB.resolve({ summary: 'new-menu-B' });
    await runB;
    assert.deepEqual(rendered, [{ summary: 'new-menu-B' }]);
    assert.equal(runner.isBusy, false);

    // Old photo resolves LATER and must be discarded
    photoA.resolve({ summary: 'old-menu-A' });
    const outcomeA = await runA;
    assert.equal(outcomeA.stale, true);
    assert.deepEqual(rendered, [{ summary: 'new-menu-B' }]);
    assert.equal(runner.isBusy, false);
  });

  it('discards stale errors from superseded requests', async () => {
    const runner = createImageTranslationRunner();
    const photoA = createDeferred();
    const photoB = createDeferred();
    const errors = [];
    const rendered = [];

    const runA = runner.run(() => photoA.promise, {
      force: true,
      onError: (err) => errors.push(err),
      onSuccess: (res) => rendered.push(res),
    });
    const runB = runner.run(() => photoB.promise, {
      force: true,
      onError: (err) => errors.push(err),
      onSuccess: (res) => rendered.push(res),
    });

    photoA.reject(new Error('old network error'));
    const outcomeA = await runA;

    assert.equal(outcomeA.stale, true);
    assert.deepEqual(errors, []);
    assert.equal(runner.isBusy, true);

    photoB.resolve({ summary: 'new-menu-B' });
    await runB;

    assert.deepEqual(errors, []);
    assert.deepEqual(rendered, [{ summary: 'new-menu-B' }]);
    assert.equal(runner.isBusy, false);
  });

  it('ignores non-forced retranslate requests while already busy', async () => {
    const runner = createImageTranslationRunner();
    const photoA = createDeferred();
    let secondStarted = false;

    const runA = runner.run(() => photoA.promise, { force: false });
    const runDuplicate = await runner.run(
      () => {
        secondStarted = true;
        return Promise.resolve({ summary: 'dup' });
      },
      { force: false }
    );

    assert.equal(runDuplicate.ignored, true);
    assert.equal(secondStarted, false);

    photoA.resolve({ summary: 'menu-A' });
    await runA;
  });

  it('invalidates in-flight translation when switching photo without starting a new translation', async () => {
    const runner = createImageTranslationRunner();
    const photoA = createDeferred();
    const rendered = [];
    const busyStates = [];

    const runA = runner.run(() => photoA.promise, {
      force: true,
      onBusyChange: (b) => busyStates.push(b),
      onSuccess: (res) => rendered.push(res),
    });

    runner.invalidate((b) => busyStates.push(b));
    assert.equal(runner.isBusy, false);

    photoA.resolve({ summary: 'old-menu-A' });
    const outcomeA = await runA;

    assert.equal(outcomeA.stale, true);
    assert.deepEqual(rendered, []);
    assert.equal(busyStates[busyStates.length - 1], false);
  });
});
