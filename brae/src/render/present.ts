/** On SwiftShader the browser synchronously reads the whole WebGL canvas to
 * present it. Let WebGL copy into a reusable buffer offscreen instead. Only
 * touch its bytes once the fence is signalled. Other drivers present directly. */
export function softwareDisplay(source: HTMLCanvasElement) {
  const gl = source.getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  if (!gl || !info || !/SwiftShader/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) return null;

  const screen = source.cloneNode(false) as HTMLCanvasElement;
  const ctx = screen.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) return null;
  let buffer: WebGLBuffer | null = gl.createBuffer();
  if (!buffer) return null;
  let fence: WebGLSync | null = null;
  let shown = false;
  let image: ImageData | null = null;
  let bytes: Uint8ClampedArray<ArrayBuffer>;
  source.replaceWith(screen);
  source.addEventListener('webglcontextrestored', () => {
    buffer = gl.createBuffer();
    fence = image = null;
  });

  const show = (w: number, h: number, pixels: ImageData | null): void => {
    if (screen.width !== w) screen.width = w;
    if (screen.height !== h) screen.height = h;
    if (pixels) ctx.putImageData(pixels, 0, 0);
    else ctx.drawImage(source, 0, 0);
    if (!shown) {
      screen.classList.add('on');
      shown = true;
    }
  };
  const send = (): void => {
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
    if (!w || !h || gl.isContextLost()) return;
    // If the device cannot allocate a transfer buffer after recovery, keep
    // showing the game rather than leaving the last picture frozen.
    if (!buffer) return show(w, h, null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    if (!image || image.width !== w || image.height !== h) {
      // The extra row is scratch space for turning WebGL's bottom row into the last row.
      bytes = new Uint8ClampedArray(w * (h + 1) * 4);
      image = new ImageData(bytes.subarray(0, w * h * 4), w, h);
    }
    // Keep the buffer object, but orphan the previous transfer's storage.
    // Rewriting a fenced READ allocation discards Chrome's shadow copy.
    gl.bufferData(gl.PIXEL_PACK_BUFFER, image.data.byteLength, gl.STREAM_READ);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!fence && !gl.isContextLost()) show(w, h, null);
  };

  const ready = (): boolean => {
    if (!fence || !image) return true;
    const state = gl.clientWaitSync(fence, 0, 0);
    if (state === gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(fence);
    fence = null;
    if (state === gl.WAIT_FAILED) {
      gl.deleteBuffer(buffer);
      buffer = null;
      return true;
    }
    const { width: w, height: h } = image;
    if (w !== gl.drawingBufferWidth || h !== gl.drawingBufferHeight) return true;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, image.data);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const row = w * 4, end = row * h;
    for (let top = 0, bottom = end - row; top < bottom; top += row, bottom -= row) {
      bytes.copyWithin(end, top, top + row);
      bytes.copyWithin(top, bottom, bottom + row);
      bytes.copyWithin(bottom, end, end + row);
    }
    show(w, h, image);
    return true;
  };
  return { screen, send, ready, get shown() { return shown; } };
}
