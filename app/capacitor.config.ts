import type { CapacitorConfig } from '@capacitor/cli';

const BACKGROUND = '#0E0B0C';

const config: CapacitorConfig = {
  appId: 'ro.nibi.app',
  appName: 'Nibi',
  webDir: 'dist',
  backgroundColor: BACKGROUND,
  server: {
    // http://localhost is still a secure context (camera, motion, GPS work), and unlike
    // https it may talk to the relay on the portal laptop over plain http / ws.
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    backgroundColor: BACKGROUND,
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      // Edge-to-edge: the page has viewport-fit=cover and pads itself with env(safe-area-inset-*).
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      // DARK = dark content behind the bars, so light status/navigation icons.
      style: 'DARK',
    },
  },
};

export default config;
