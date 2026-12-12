import type { CapacitorConfig } from '@capacitor/cli';

const BACKGROUND = '#050507';

const config: CapacitorConfig = {
  appId: 'ro.nibi.app',
  appName: 'Nibi',
  webDir: 'dist',
  backgroundColor: BACKGROUND,
  server: {
    // https://localhost: a secure context, so getUserMedia, geolocation and the Battery API work.
    androidScheme: 'https',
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
      iconColor: '#FF5A2A',
    },
  },
};

export default config;
