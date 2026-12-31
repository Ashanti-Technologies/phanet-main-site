const UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?!s--)/;

/** Signed or private URLs can't be changed: a new transformation breaks the signature. */
export const isResizable = (src: string) => UPLOAD.test(src);

export function cloudinaryResize(src: string, width: number) {
  return src.replace(UPLOAD, `$1c_limit,w_${width},q_auto,f_auto/`);
}
