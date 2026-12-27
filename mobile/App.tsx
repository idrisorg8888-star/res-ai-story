import { useEffect } from 'react';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ThemeProvider, useAppTheme } from '../src/components';
import DubbingScreen from './src/screens/DubbingScreen';

function AppShell() {
  const { palette } = useAppTheme();

  useEffect(() => {
    if (Platform.OS === 'web') {
      const doc = (globalThis as unknown as { document?: { title: string } }).document;
      if (doc) {
        doc.title = 'RES Ai Story Pro v1.0';
      }
    }
  }, []);

  return (
    <>
      <StatusBar style={palette.statusBarStyle} />
      <DubbingScreen />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}
