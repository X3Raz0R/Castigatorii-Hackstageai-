import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/shell.css';
import { App } from './App';
import { NibiWordmark } from './assets/Logo';
import { boot } from './lib/boot';
import { getStrings } from './lib/i18n';
import { useUi } from './state/ui';
import { Spinner } from './ui';
import { shellStrings } from './ui/strings';

function Splash() {
  return (
    <div className="nb-splash" role="status" aria-label="Nibi">
      <NibiWordmark className="nb-splash__mark" height={56} pulse />
      <span className="nb-splash__busy">
        <Spinner size={22} />
      </span>
    </div>
  );
}

const root = createRoot(document.getElementById('root')!);
root.render(<Splash />);

/** Long enough for the wordmark to register, short enough not to feel like a loading screen. */
const MIN_SPLASH_MS = 350;

async function start(): Promise<void> {
  const minimum = new Promise<void>((resolve) => setTimeout(resolve, MIN_SPLASH_MS));
  let failed = false;
  try {
    await boot();
  } catch (err) {
    // Offline-first: a failed boot step (storage, network) must not keep the user out.
    console.error('[nibi] boot failed', err);
    failed = true;
  }
  await minimum;
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  if (failed) useUi.getState().toast(getStrings(shellStrings).bootFailed, 'warn');
}

void start();
