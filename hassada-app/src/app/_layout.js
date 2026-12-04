import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic';
import { AuthProvider, useAuth } from '../lib/auth';
import { C } from '../lib/theme';

const PUBLIC = ['login', 'register'];

function Guard() {
  const { ready, signedIn } = useAuth();
  const segments = useSegments();
  useEffect(() => {
    if (!ready) return;
    const isPublic = PUBLIC.includes(segments[0]);
    if (!signedIn && !isPublic) router.replace('/login');
    if (signedIn && isPublic) router.replace('/');
  }, [ready, signedIn, segments]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center' }}><ActivityIndicator color={C.green} /></View>;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }} />;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_600SemiBold, IBMPlexSansArabic_700Bold });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Guard />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
