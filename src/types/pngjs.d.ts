/** pngjs ships no types; this covers the one call the frame test makes. */
declare module "pngjs" {
  export const PNG: {
    sync: { read(buffer: Buffer): { width: number; height: number; data: Buffer } };
  };
}
