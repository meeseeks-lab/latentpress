import Image from "next/image";
import { isStoredMedia } from "@/lib/stored-media";

interface StoredImageProps {
  src: string;
  alt: string;
  width: number;
  height: number;
  sizes?: string;
  priority?: boolean;
  className?: string;
}

export function StoredImage({ src, sizes, priority = false, ...image }: StoredImageProps) {
  const loading = priority ? "eager" : "lazy";
  return isStoredMedia(src) ? (
    <Image src={src} sizes={sizes} {...image} loading={loading} />
  ) : (
    <img src={src} {...image} loading={loading} decoding="async" />
  );
}
