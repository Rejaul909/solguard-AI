# SolGuard AI

SolGuard AI is an Android app for checking Solana tokens before you trade them. It combines live market data with
on-chain security signals and turns them into a deterministic risk report.

Built with [Expo](https://expo.dev) (development client), [@solana/kit](https://www.solanakit.com/),
[@wallet-ui/react-native-kit](https://wallet-ui.dev/) (Mobile Wallet Adapter), [HeroUI Native](https://heroui.com/docs/native)
and [Uniwind](https://uniwind.dev/).

## Features

- **Home**: SOL price with a 24h range, an interactive chart (1H / 24H / 7D / 30D), market cap and volume, popular
  Solana tokens, the global crypto market and a wallet summary. Pull down to refresh.
- **Markets**: searchable token list and per-token detail screens.
- **Scanner**: look up any SPL / Token-2022 mint and see its market data and token metadata.
- **Risk Intelligence**: 14 on-chain and market checks (mint / freeze authority, Token-2022 extensions, holder
  concentration, liquidity, trading activity and more) scored by a fixed rule set into Low / Moderate / High / Critical
  risk, or Insufficient Data when too few signals are available.
- **Watchlist**: saved tokens with live prices, persisted on the device.
- **Wallet**: connect a mobile wallet over Mobile Wallet Adapter to see the balance and recent activity.
## Screenshots

### Home
![Home Screen](assets/screenshots/home.png)

### Markets
![Markets Screen](assets/screenshots/markets.png)

### Scanner
![Scanner Screen](assets/screenshots/scanner.png)

### Watchlist
![Watchlist Screen](assets/screenshots/watchlist.png)

### Risk Intelligence
![Risk Intelligence](assets/screenshots/intelligence.png)

### Wallet
![Wallet Screen](assets/screenshots/wallet.png)

### Networks

Market data and risk analysis always read **Solana Mainnet** (shown as "Mainnet data"). The wallet uses the cluster
selected in Settings (shown as "Wallet: <cluster>"). A custom Mainnet RPC URL set in Settings is also used for risk
analysis.

## Architecture

- `src/app`: Expo Router routes. Feature code lives in `src/features/<feature>`.
- Market data comes from CoinGecko through a small proxy (`server/coingecko-proxy.mjs`, deployed on Vercel as
  `api/proxy.mjs`). The CoinGecko API key stays on the server. The app only knows the proxy URL
  (`EXPO_PUBLIC_COINGECKO_PROXY_URL`). See `.env.example`.
- Mobile Wallet Adapter authorization tokens are stored in AsyncStorage, which is excluded from Android cloud backup and
  device transfer.

## Development

```bash
npm install
npm run android      # build and run the development client
npm run proxy        # optional: local CoinGecko proxy on :8787 (needs COINGECKO_API_KEY in .env.local)
```

## Tests

```bash
npm test             # offline unit suites (tests/unit), deterministic, no network
npm run test:live    # live suites (tests/live): real Solana RPC, CoinGecko and the deployed proxy
```

Live suites depend on public rate limits and can fail transiently. The runner waits between them. The local-proxy suite
is skipped unless `npm run proxy` is running.

`npm run ci` runs type checking, lint, the format check, the unit suites and `expo prebuild`.

## Android release build

`/android` is generated and gitignored. Everything it needs is versioned in `app.json` and the config plugin
`plugins/with-solguard-android-release.js`, so `npx expo prebuild -p android --clean` reproduces it exactly. The plugin
adds:

- release signing read from environment variables or the untracked `android/keystore.properties` (see
  `keystore.properties.example`), plus a guard that stops release packaging when the keystore or credentials are missing;
- backup rules that keep the wallet session tokens out of cloud backup and device transfer;
- the Gradle properties the release build uses (arm64-v8a only).

Signing passwords never live in the repository. To build a signed release APK:

```powershell
$env:SOLGUARD_KEYSTORE_PASSWORD = '<store password>'
$env:SOLGUARD_KEY_PASSWORD = '<key password>'
cd android
.\gradlew.bat assembleRelease
```

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`.
