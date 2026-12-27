import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Moon, Sun } from 'lucide-react-native';
import { useAppTheme } from './ThemeContext';

export function ThemeSwitcher() {
  const { themeMode, palette, setThemeMode } = useAppTheme();
  const isLight = themeMode === 'light';

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={[
          styles.toggleBtn,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
          },
        ]}
        onPress={() => setThemeMode(isLight ? 'dark' : 'light')}
      >
        {isLight ? (
          <Sun color="#F59E0B" size={14} />
        ) : (
          <Moon color="#38BDF8" size={14} />
        )}
        <Text style={[styles.toggleText, { color: palette.text }]}>
          {isLight ? 'Light' : 'Dark'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
