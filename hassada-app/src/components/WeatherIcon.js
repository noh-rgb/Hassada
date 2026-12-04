// Maps the backend's weather icon key to a drawing.
import { Sun, CloudSun, Cloud, CloudFog, CloudDrizzle, CloudRain, Snowflake, CloudLightning } from 'lucide-react-native';
import { C } from '../lib/theme';

const ICONS = { sun: Sun, partly_cloudy: CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: Snowflake, storm: CloudLightning };

export function WeatherIcon({ icon, size = 28, color = C.greenDark }) {
  const I = ICONS[icon] || CloudSun;
  return <I size={size} color={color} strokeWidth={1.6} />;
}
