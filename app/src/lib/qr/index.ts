/** QR scanning and rendering. Everything runs on the device; nothing is fetched. */
export { QrCode } from './QrCode';
export type { QrCodeProps } from './QrCode';
export { QrScanner, cameraUnavailable, classifyCameraError, stopStream } from './QrScanner';
export type { QrScannerProps, ScannerErrorCode } from './QrScanner';
export { readVideo } from './live';
export { isTicketCode, parseQr, ticketQrPayload, userQrPayload } from './parse';
export type { ParsedQr, QrKind } from './parse';
