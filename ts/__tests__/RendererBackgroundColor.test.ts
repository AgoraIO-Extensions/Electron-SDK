// CSD-80880: VideoCanvas.backgroundColor (0xRRGGBBAA) fills the view container for every
// renderer, including the <video> renderer, and follows later context updates.
import { RenderModeType } from '../Private/AgoraMediaBase';
import { toCssRgba } from '../Renderer/IRenderer';
import { VideoElementRenderer } from '../Renderer/VideoElementRenderer';
import { WebGLRenderer } from '../Renderer/WebGLRenderer';

jest.mock('../Renderer/WebGLRenderer/webgl-utils', () => ({
  createProgramFromSources: jest.fn(),
}));

test.each([
  [0x000000ff, 'rgba(0, 0, 0, 1)'],
  [0xff0000ff, 'rgba(255, 0, 0, 1)'],
  [0x0000ff80, 'rgba(0, 0, 255, 0.502)'],
  [0x00000000, 'rgba(0, 0, 0, 0)'],
  [0xffffffff, 'rgba(255, 255, 255, 1)'],
])('toCssRgba(0x%s)', (color, css) => {
  expect(toCssRgba(color)).toBe(css);
});

describe.each([
  ['WebGLRenderer', () => new WebGLRenderer()],
  ['VideoElementRenderer', () => new VideoElementRenderer()],
])('%s', (_name, create) => {
  const withContainer = () => {
    const renderer = create();
    const container = { style: {} as Record<string, string> };
    renderer.container = container as unknown as HTMLElement;
    return { renderer, container };
  };

  test('applies backgroundColor from the first context', () => {
    const { renderer, container } = withContainer();
    renderer.setContext({ backgroundColor: 0xff0000ff });
    expect(container.style.backgroundColor).toBe('rgba(255, 0, 0, 1)');
  });

  test('updates backgroundColor on a later context change', () => {
    const { renderer, container } = withContainer();
    renderer.setContext({ backgroundColor: 0xff0000ff });
    renderer.setContext({
      backgroundColor: 0x00ff00ff,
      renderMode: RenderModeType.RenderModeFit,
    });
    expect(container.style.backgroundColor).toBe('rgba(0, 255, 0, 1)');
  });

  test('leaves the container untouched when backgroundColor is not set', () => {
    const { renderer, container } = withContainer();
    renderer.setContext({ renderMode: RenderModeType.RenderModeHidden });
    expect(container.style.backgroundColor).toBeUndefined();
  });
});
