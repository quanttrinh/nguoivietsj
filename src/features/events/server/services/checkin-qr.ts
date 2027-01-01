import { encodeQR } from "qr";

const QR_OPTIONS = { border: 2, ecc: "medium" } as const;

/** Check-in code for emails, where SVG images don't show. */
export function createCheckinQrGif(registrationId: string): Uint8Array {
  return encodeQR(registrationId, "gif", { ...QR_OPTIONS, scale: 6 });
}

/** Check-in code for pages. Its background is transparent. */
export function createCheckinQrSvg(registrationId: string): string {
  return encodeQR(registrationId, "svg", QR_OPTIONS);
}
