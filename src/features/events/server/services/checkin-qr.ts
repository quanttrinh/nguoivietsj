import { encodeQR } from "qr";

const QR_OPTIONS = { border: 2, ecc: "medium" } as const;

/** Check-in code for emails, where SVG images don't show. */
export const createCheckinQrGif = (registrationId: string): Uint8Array =>
  encodeQR(registrationId, "gif", { ...QR_OPTIONS, scale: 6 });

/** Check-in code for pages. Its background is transparent. */
export const createCheckinQrSvg = (registrationId: string): string =>
  encodeQR(registrationId, "svg", QR_OPTIONS);
