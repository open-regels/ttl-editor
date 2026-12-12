import { fitWithin, readScaledImage, VENDOR_LOGO_MAX_SIDE } from './logoImage';

/**
 * Vendor logos are scaled down before they are stored (#336 in
 * linked-data-explorer). Read as-is, a large file made the publish body pass
 * the backend's 10 MB limit, and the whole publish failed with 413 instead of
 * just the logo.
 *
 * Unlike the organisation logo (cropped to a 256 x 256 square), a vendor logo
 * keeps its proportions: they are often wide wordmarks.
 */
describe('fitWithin', () => {
  test('leaves an image that already fits unchanged', () => {
    expect(fitWithin(300, 120, 512)).toEqual({ width: 300, height: 120 });
    expect(fitWithin(512, 512, 512)).toEqual({ width: 512, height: 512 });
  });

  test('scales a wide image to the maximum width, keeping its proportions', () => {
    expect(fitWithin(4000, 1000, 512)).toEqual({ width: 512, height: 128 });
  });

  test('scales a tall image to the maximum height, keeping its proportions', () => {
    expect(fitWithin(900, 3600, 512)).toEqual({ width: 128, height: 512 });
  });

  test('never rounds a side down to zero', () => {
    expect(fitWithin(10000, 1, 512)).toEqual({ width: 512, height: 1 });
  });

  test('the vendor maximum is 512 pixels on the longest side', () => {
    expect(VENDOR_LOGO_MAX_SIDE).toBe(512);
  });
});

/**
 * An SVG with only a viewBox can decode with a width and height of 0. Drawn
 * as-is, that is a 0 x 0 canvas whose toDataURL() is "data:,", which was then
 * stored and published as the logo (#282).
 */
describe('readScaledImage', () => {
  const RealImage = global.Image;

  // jsdom does not decode images: this one "loads" with the size it is given.
  const imageOfSize = (width, height) =>
    class {
      constructor() {
        this.width = width;
        this.height = height;
      }

      set src(_value) {
        setTimeout(() => this.onload());
      }
    };

  afterEach(() => {
    global.Image = RealImage;
  });

  const svg = () => new File(['<svg viewBox="0 0 10 10"/>'], 'logo.svg', { type: 'image/svg+xml' });

  test.each([
    [0, 0],
    [0, 40],
    [40, 0],
  ])('rejects an image that decodes as %i x %i, instead of storing an empty logo', async (w, h) => {
    global.Image = imageOfSize(w, h);
    await expect(readScaledImage(svg())).rejects.toThrow(/no size/);
  });
});
