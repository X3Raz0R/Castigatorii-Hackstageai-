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
    // Required by @capacitor-community/background-geolocation: with the default bridge Android
    // stops delivering location callbacks to the WebView after ~5 minutes in the background.
    useLegacyBridge: true,
  },
  plugins: {
    SystemBars: {
      // Edge-to-edge: the page has viewport-fit=cover and pads itself with env(safe-area-inset-*).
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      // DARK = dark content behind the bars, so light status/navigation icons.
      style: 'DARK',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_nibi',
      iconColor: '#FFA0D1',
    },
  },
};

export default config;
