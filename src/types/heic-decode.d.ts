/**
 * heic-decode ships no types. Only the single call Revo makes is declared,
 * rather than a speculative full surface.
 */
declare module 'heic-decode' {
  interface DecodedImage {
    width: number;
    height: number;
    /** Raw RGBA, four bytes per pixel. */
    data: ArrayBufferLike;
  }
  export default function decode(input: { buffer: Buffer }): Promise<DecodedImage>;
}
