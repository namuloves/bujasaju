# 부자사주 mobile

Use Node 22.13 or newer. Install dependencies from the repository root.

```sh
npm ci
```

Start the Next.js API from the repository root.

```sh
npm run dev -- --hostname 0.0.0.0
```

In a second terminal, start Expo with the API origin your device can reach.
Use `http://localhost:3000` from the iOS simulator, `http://10.0.2.2:3000`
from the Android emulator, or the computer’s LAN address from a physical
device. An HTTPS Next.js preview origin also works.

```sh
EXPO_PUBLIC_API_URL=http://localhost:3000 npm run mobile
```

With no override, the app requests the birthday and browse APIs at `https://bujasaju.com`.
Deploy the Next.js routes before using that default in a distributed build.

Run `npm run mobile:readings` from the root after editing the website’s
일주 summaries to refresh the small copy bundled into the app.
