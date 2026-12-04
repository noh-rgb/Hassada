# HASSADA app (حصّادة)

Phone app built from the HASSADA Figma screens, connected to `hassada-backend`.
React Native with Expo (SDK 58), Expo Router, right-to-left Arabic, font IBM Plex Sans Arabic.

## Run it

You need Node.js 22+ and the **Expo Go** app on your phone (Play Store / App Store).

1. Start the backend first, in its own terminal:
   ```
   cd hassada-backend
   npm run dev
   ```
2. In a second terminal:
   ```
   cd hassada-app
   npm install
   npx expo start
   ```
3. Scan the QR code with Expo Go (Android) or the Camera app (iPhone).
   The phone and the computer must be on the **same Wi-Fi**.
4. Sign in: **20000001** / **hassada2026** (Fatma, demo data).

To try it in the browser instead: press `w` in the Expo terminal.

### How the app finds the backend

It uses the computer that runs `npx expo start`, port 3000, automatically.
If that does not work (another network, a server online), create a `.env` file in `hassada-app`:

```
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api
```

Replace the address with your computer's IP (`ipconfig` on Windows) or your online server, then restart `npx expo start`.
The sign-in screen shows the address the app is using.

If the phone says it cannot reach the server on Windows: allow Node.js through the firewall
(Windows Security → Firewall → Allow an app → Node.js, private networks).

## Screens

| Figma screen | File | Backend |
|---|---|---|
| التسجيل والتفضيلات | `src/app/register.js` (+ `login.js`) | `/auth/register`, `/meta`, `/markets` |
| الرئيسية | `src/app/(tabs)/index.js` | `/home` |
| أسعار السوق | `src/app/(tabs)/prices.js` | `/prices` |
| مقارنة الأسواق | `src/app/(tabs)/compare.js` | `/prices/markets` |
| خريطة الأسواق | `src/app/(tabs)/markets.js` | `/markets`, follow |
| مخزوني | `src/app/(tabs)/inventory.js` | `/inventory` |
| إضافة محصول جديد | `src/app/add-harvest.js` | `POST /batches` |
| sell item | `src/app/sell.js` | `POST /listings`, `/prices/compare` |
| الطقس الفلاحي | `src/app/weather.js` | `/weather` |
| النصائح الفلاحية | `src/app/tip/[id].js` | `/tips/:id`, save |
| التنبيهات | `src/app/alerts.js` | `/alerts` |
| حسابي | `src/app/(tabs)/account.js` | `/me` |
| Assistant (orange button) | `src/components/VoiceAssistant.js` | `POST /voice` |

Shared parts: `src/components/ui.js` (buttons, chips, cards, dropdowns), `src/components/Screen.js` (header and page),
`src/lib/theme.js` (colours from Figma), `src/lib/api.js` (backend calls).

## Notes

- Photos in `assets/img` were cut from Figma screenshots, so they are low resolution. For sharp images, export them
  from Figma at 2x and replace the files with the same names.
- The assistant takes typed text; to speak, use the microphone key of the phone keyboard. Answers are read aloud.
- The markets map is illustrative, like the design. "الاتجاهات" opens Google Maps.
- Not built yet: the desktop home screen, and the Bluetooth link to the cart (needs a development build, not Expo Go).
