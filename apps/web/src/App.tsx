import { SUPPORTED_LOCALES } from '@liga-gimel/shared';

// Day 1 placeholder. Only the brand name is shown until i18next arrives (Day 12).
// The locale comes from packages/shared to prove the workspace wiring.
const DEFAULT_LOCALE = SUPPORTED_LOCALES[0];

export function App() {
  return (
    <main lang={DEFAULT_LOCALE}>
      <h1>Liga Gimel</h1>
    </main>
  );
}
