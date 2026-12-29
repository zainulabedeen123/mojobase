import 'react-native-url-polyfill/auto';
import React, { useEffect, useState } from 'react';
import { AppState, Button, Linking, SafeAreaView, Text } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { createClient } from '@mojobase/sdk';
import { mobileAuth } from '@mojobase/sdk/mobile';

export const client = createClient({
  baseUrl: 'https://your-project.mojobase.dev',
  anonKey: 'REPLACE_WITH_PUBLIC_ANON_KEY',
  isServerMode: true,
  auth: { detectOAuthCallback: false },
});

const mobile = mobileAuth(client, {
  openURL: (url) => Linking.openURL(url),
  storage: {
    getItem: SecureStore.getItemAsync,
    setItem: SecureStore.setItemAsync,
    removeItem: SecureStore.deleteItemAsync,
  },
  crypto: {
    randomBytes: Crypto.getRandomBytesAsync,
    async sha256(text) {
      const bytes = Uint8Array.from([...text], (c) => c.charCodeAt(0));
      return new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes));
    },
  },
  onRefreshError: () => console.warn('Session refresh failed. Reconnect and try again.'),
});

export default function App() {
  const [status, setStatus] = useState('Signed out');
  const failure = () => setStatus('Could not finish. Check your connection or sign in again.');
  useEffect(() => {
    let active = true;
    async function receive(url: string) {
      const user = await mobile.handleURL(url);
      if (active && user) setStatus('Signed in as ' + user.email);
    }
    async function restore() {
      const user = await mobile.restoreSession();
      if (active && user) setStatus('Signed in as ' + user.email);
    }
    const links = Linking.addEventListener('url', ({ url }) => void receive(url).catch(failure));
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'active') void restore().catch(failure);
    });
    void Linking.getInitialURL()
      .then(async (url) => {
        if (!active) return;
        if (url && url.startsWith(mobile.callbackURL + '?')) await receive(url);
        else await restore();
      })
      .catch(failure);
    return () => {
      active = false;
      links.remove();
      state.remove();
      mobile.stopAutoRefresh();
    };
  }, []);
  return (
    <SafeAreaView>
      <Text>{status}</Text>
      <Button
        title="Continue with Google"
        onPress={() => void mobile.signInWithGoogle().catch(failure)}
      />
      <Button title="Cancel sign-in" onPress={() => void mobile.cancel().catch(failure)} />
      <Button
        title="Sign out"
        onPress={() =>
          void mobile
            .signOut()
            .then(() => setStatus('Signed out'))
            .catch(failure)
        }
      />
    </SafeAreaView>
  );
}
