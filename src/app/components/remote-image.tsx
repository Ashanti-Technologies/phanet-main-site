"use client";

import Image, { type ImageLoaderProps, type ImageProps } from "next/image";
import { cloudinaryResize, isResizable } from "@/lib/cloudinary-resize";

const loader = ({ src, width }: ImageLoaderProps) => cloudinaryResize(src, width);

/**
 * next/image for pictures hosted elsewhere, without using Vercel's image quota:
 * Cloudinary resizes its own, other remote URLs (YouTube, signed Cloudinary) load
 * as they are, and local files still go through the Next optimizer.
 */
export default function RemoteImage({ alt, ...props }: ImageProps) {
  const { src } = props;
  if (typeof src !== "string" || !/^https?:/.test(src)) return <Image alt={alt} {...props} />;
  if (isResizable(src)) return <Image alt={alt} {...props} loader={loader} />;
  return <Image alt={alt} {...props} unoptimized />;
}
