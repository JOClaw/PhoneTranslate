import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compressImageFile } from '../js/image-utils.js';

const originalDocument = globalThis.document;
const originalImage = globalThis.Image;
const originalFileReader = globalThis.FileReader;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

function installBrowserImageMocks({
  decodedWidth = 800,
  decodedHeight = 600,
  objectUrl = 'blob:https://phonetranslate.example/mock-image-1',
  reencodedDataUrl = 'data:image/jpeg;base64,CLEAN_REENCODED_JPEG',
  failImageLoad = false,
} = {}) {
  const canvasCalls = [];
  const createdUrls = [];
  const revokedUrls = [];
  const loadedSrcs = [];

  globalThis.FileReader = class ForbiddenFileReader {
    constructor() {
      throw new Error('FileReader should not be used to decode uploaded images');
    }
  };

  URL.createObjectURL = (file) => {
    createdUrls.push({ file, url: objectUrl });
    return objectUrl;
  };
  URL.revokeObjectURL = (url) => {
    revokedUrls.push(url);
  };

  globalThis.Image = class MockImage {
    set src(value) {
      this._src = value;
      loadedSrcs.push(value);
      this.width = decodedWidth;
      this.height = decodedHeight;
      this.naturalWidth = decodedWidth;
      this.naturalHeight = decodedHeight;
      queueMicrotask(() => {
        if (failImageLoad) {
          this.onerror?.(new Error('decode error'));
        } else {
          this.onload?.();
        }
      });
    }
    get src() {
      return this._src;
    }
  };

  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const record = {
        width: 0,
        height: 0,
        fillStyle: null,
        fillRectArgs: null,
        drawImageArgs: null,
        toDataURLArgs: null,
        revokedBeforeDraw: false,
      };
      canvasCalls.push(record);
      return {
        set width(w) {
          record.width = w;
        },
        get width() {
          return record.width;
        },
        set height(h) {
          record.height = h;
        },
        get height() {
          return record.height;
        },
        getContext(kind) {
          assert.equal(kind, '2d');
          return {
            set fillStyle(val) {
              record.fillStyle = val;
            },
            fillRect(...args) {
              record.fillRectArgs = args;
            },
            drawImage(...args) {
              record.revokedBeforeDraw = revokedUrls.includes(objectUrl);
              record.drawImageArgs = args;
            },
          };
        },
        toDataURL(mime, quality) {
          record.toDataURLArgs = [mime, quality];
          return reencodedDataUrl;
        },
      };
    },
  };

  return { canvasCalls, createdUrls, revokedUrls, loadedSrcs };
}

afterEach(() => {
  globalThis.document = originalDocument;
  globalThis.Image = originalImage;
  globalThis.FileReader = originalFileReader;
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe('m4: always re-encode images through canvas to strip EXIF metadata', () => {
  it('re-encodes small (< 800 KB) JPEG files through canvas instead of returning raw bytes', async () => {
    const { canvasCalls } = installBrowserImageMocks({
      decodedWidth: 800,
      decodedHeight: 600,
      reencodedDataUrl: 'data:image/jpeg;base64,STRIPPED_JPEG',
    });

    const smallJpeg = { type: 'image/jpeg', size: 120 * 1024 };
    const result = await compressImageFile(smallJpeg);

    assert.equal(canvasCalls.length, 1);
    assert.equal(canvasCalls[0].width, 800);
    assert.equal(canvasCalls[0].height, 600);
    assert.equal(canvasCalls[0].fillStyle, '#FFFFFF');
    assert.deepEqual(canvasCalls[0].fillRectArgs, [0, 0, 800, 600]);
    assert.deepEqual(canvasCalls[0].toDataURLArgs, ['image/jpeg', 0.92]);
    assert.equal(result.mimeType, 'image/jpeg');
    assert.equal(result.base64, 'STRIPPED_JPEG');
    assert.equal(result.dataUrl, 'data:image/jpeg;base64,STRIPPED_JPEG');
  });

  it('re-encodes small PNG files onto white canvas backdrop as JPEG', async () => {
    const { canvasCalls } = installBrowserImageMocks({
      decodedWidth: 400,
      decodedHeight: 300,
      reencodedDataUrl: 'data:image/jpeg;base64,PNG_AS_CLEAN_JPEG',
    });

    const smallPng = { type: 'image/png', size: 50 * 1024 };
    const result = await compressImageFile(smallPng);

    assert.equal(canvasCalls.length, 1);
    assert.equal(canvasCalls[0].fillStyle, '#FFFFFF');
    assert.deepEqual(canvasCalls[0].fillRectArgs, [0, 0, 400, 300]);
    assert.equal(result.mimeType, 'image/jpeg');
    assert.equal(result.base64, 'PNG_AS_CLEAN_JPEG');
  });

  it('scales down oversized images to fit within maxDimension', async () => {
    const { canvasCalls } = installBrowserImageMocks({
      decodedWidth: 3200,
      decodedHeight: 1600,
      reencodedDataUrl: 'data:image/jpeg;base64,SCALED_JPEG',
    });

    const largePhoto = { type: 'image/jpeg', size: 3 * 1024 * 1024 };
    const result = await compressImageFile(largePhoto, 1600, 0.92);

    assert.equal(canvasCalls.length, 1);
    assert.equal(result.width, 1600);
    assert.equal(result.height, 800);
    assert.equal(canvasCalls[0].width, 1600);
    assert.equal(canvasCalls[0].height, 800);
  });
});

describe('m5: decode images via URL.createObjectURL without FileReader', () => {
  it('decodes via object URL, keeps it alive until drawImage, and revokes it afterward', async () => {
    const objectUrl = 'blob:https://phonetranslate.example/photo-42';
    const { canvasCalls, createdUrls, revokedUrls, loadedSrcs } = installBrowserImageMocks({
      decodedWidth: 1200,
      decodedHeight: 900,
      objectUrl,
      reencodedDataUrl: 'data:image/jpeg;base64,COMPRESSED_PREVIEW',
    });

    const file = { type: 'image/jpeg', size: 5 * 1024 * 1024 };
    const result = await compressImageFile(file);

    assert.equal(createdUrls.length, 1);
    assert.equal(createdUrls[0].file, file);
    assert.deepEqual(loadedSrcs, [objectUrl]);
    assert.equal(canvasCalls[0].revokedBeforeDraw, false);
    assert.deepEqual(revokedUrls, [objectUrl]);
    assert.equal(result.dataUrl, 'data:image/jpeg;base64,COMPRESSED_PREVIEW');
  });

  it('revokes object URL even when image decoding fails', async () => {
    const objectUrl = 'blob:https://phonetranslate.example/bad-photo';
    const { revokedUrls } = installBrowserImageMocks({
      objectUrl,
      failImageLoad: true,
    });

    const badFile = { type: 'image/heic', size: 200 * 1024 };
    await assert.rejects(() => compressImageFile(badFile), /圖片格式無法解析/);
    assert.deepEqual(revokedUrls, [objectUrl]);
  });
});
