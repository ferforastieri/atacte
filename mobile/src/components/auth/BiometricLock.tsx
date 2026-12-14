import React, { ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BlurView } from 'expo-blur';
import * as LocalAuthentication from 'expo-local-authentication';
import { Ionicons } from '@expo/vector-icons';
import { Button, Input } from '../shared';
import { IconTile } from '../shared/IconTile';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import api from '../../lib/axios';

const BiometricContext = createContext({ enabled: false, changeEnabled: async (_enabled: boolean): Promise<void> => {} });
export const useBiometricLock = () => useContext(BiometricContext);

type BiometricResult = { ok: boolean; message: string };

async function authenticateWithBiometrics(): Promise<BiometricResult> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = hasHardware && (await LocalAuthentication.isEnrolledAsync());
    if (!hasHardware || !isEnrolled) {
      return { ok: false, message: 'Biometria indisponível neste aparelho. Use a senha da conta.' };
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Desbloquear Atacte',
      disableDeviceFallback: true,
      biometricsSecurityLevel: 'strong',
      cancelLabel: 'Cancelar',
    });
    if (result.success) return { ok: true, message: '' };
    return { ok: false, message: 'Biometria não confirmada. Use a senha da conta.' };
  } catch {
    return { ok: false, message: 'Não foi possível usar a biometria. Use a senha da conta.' };
  }
}

export default function BiometricLock({ children }: { children: ReactNode }) {
  const { isAuthenticated, user, logout } = useAuth();
  const { colors, isDark } = useTheme();
  const [enabled, setEnabled] = useState(false), [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(true), [promptPassword, setPromptPassword] = useState(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [resumeTick, setResumeTick] = useState(0);
  const authenticating = useRef(false);
  const wasBackground = useRef(false);
  const key = 'atacte:biometric:' + (user?.id || '');

  useEffect(() => {
    let active = true;
    setReady(false);
    setLocked(true);
    setPromptPassword(false);
    setPassword('');
    setMessage('');
    AsyncStorage.getItem(key)
      .then((value) => {
        if (active) {
          setEnabled(value === 'true');
          setReady(true);
        }
      })
      .catch(() => {
        if (active) {
          setEnabled(true);
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [key, isAuthenticated]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        if (authenticating.current) return;
        wasBackground.current = true;
        setLocked(true);
        setPromptPassword(false);
        setPassword('');
        setMessage('');
        return;
      }
      if (wasBackground.current && !authenticating.current) {
        wasBackground.current = false;
        setLocked(true);
        setPromptPassword(false);
        setResumeTick((tick) => tick + 1);
      }
    });
    return () => listener.remove();
  }, []);

  const unlockContent = () => {
    if (AppState.currentState !== 'active') return;
    setLocked(false);
    setPromptPassword(false);
    setPassword('');
    setMessage('');
  };

  useEffect(() => {
    if (!isAuthenticated || !enabled || !ready || !locked || promptPassword) return;
    if (AppState.currentState !== 'active') return;
    let active = true;
    authenticating.current = true;
    setBusy(true);
    setMessage('');
    void authenticateWithBiometrics().then((result) => {
      authenticating.current = false;
      setBusy(false);
      if (!active) return;
      if (result.ok) {
        unlockContent();
        return;
      }
      setMessage(result.message);
      setPromptPassword(true);
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, enabled, ready, locked, promptPassword, resumeTick]);

  const changeEnabled = async (value: boolean) => {
    const result = await authenticateWithBiometrics();
    if (!result.ok) throw new Error(result.message);
    await AsyncStorage.setItem(key, String(value));
    setEnabled(value);
    setLocked(false);
    setPromptPassword(false);
    setMessage('');
  };

  const unlockWithPassword = async () => {
    if (busy || !password) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await api.post('/auth/reauthenticate', { password });
      if (response.data?.success === false) throw new Error('Senha não confirmada');
      unlockContent();
    } catch {
      setMessage('Senha incorreta. Tente novamente ou entre na conta de novo.');
    } finally {
      setBusy(false);
    }
  };

  const retryBiometric = () => {
    if (busy) return;
    setPromptPassword(false);
    setMessage('');
    setResumeTick((tick) => tick + 1);
  };

  const showLock = isAuthenticated && (ready ? enabled && locked : true);
  const strongScrim = Platform.OS === 'android' && Number(Platform.Version) < 31;

  const prompt = !ready ? (
    <View style={{ alignItems: 'center', gap: spacing.md }}>
      <ActivityIndicator size="large" color={colors.primaryText} />
      <Text style={{ fontSize: typography.body, color: colors.inkMuted }}>Verificando o bloqueio…</Text>
    </View>
  ) : promptPassword ? (
    <View
      style={{
        width: '100%',
        maxWidth: 420,
        padding: spacing.xl,
        borderRadius: radii['2xl'],
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        gap: spacing.md,
      }}
    >
      <View style={{ alignItems: 'center', marginBottom: spacing.xs }}>
        <IconTile size={64}>
          <Ionicons name="lock-closed-outline" size={28} color={colors.primarySoftText} />
        </IconTile>
        <Text style={{ marginTop: spacing.md, fontSize: typography.headline, fontWeight: typography.weights.bold, color: colors.ink, textAlign: 'center' }}>
          Atacte bloqueado
        </Text>
        <Text style={{ marginTop: spacing.xs, fontSize: typography.body, lineHeight: 20, color: colors.inkMuted, textAlign: 'center' }}>
          Use a senha da conta para continuar.
        </Text>
      </View>

      {message ? (
        <Text accessibilityRole="alert" style={{ fontSize: typography.body, color: colors.dangerText, lineHeight: 20 }}>{message}</Text>
      ) : null}

      <Input
        label="Senha da conta"
        placeholder="Digite sua senha"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        disabled={busy}
      />

      <Button title="Desbloquear" onPress={() => { void unlockWithPassword(); }} loading={busy} disabled={busy || !password} />
      <Button title="Tentar biometria" variant="secondary" onPress={retryBiometric} disabled={busy} />
      <Button title="Entrar novamente" variant="ghost" onPress={() => { void logout(); }} disabled={busy} />
    </View>
  ) : (
    <View style={{ alignItems: 'center', width: '100%', maxWidth: 420, padding: spacing.xl, gap: spacing.md }}>
      <IconTile size={72}>
        <Ionicons name="finger-print-outline" size={32} color={colors.primarySoftText} />
      </IconTile>
      <Text style={{ marginTop: spacing.xs, fontSize: typography.headline, fontWeight: typography.weights.bold, color: colors.ink, textAlign: 'center' }}>
        Atacte bloqueado
      </Text>
      <Text style={{ fontSize: typography.body, lineHeight: 20, color: colors.inkMuted, textAlign: 'center' }}>
        Confirme sua biometria para voltar ao aplicativo.
      </Text>
      {busy ? (
        <ActivityIndicator size="large" color={colors.primaryText} style={{ marginTop: spacing.sm }} />
      ) : (
        <Button title="Tentar biometria" variant="secondary" onPress={retryBiometric} />
      )}
      <Button title="Usar senha" variant="ghost" onPress={() => { setMessage(''); setPromptPassword(true); }} />
    </View>
  );

  return (
    <BiometricContext.Provider value={{ enabled, changeEnabled }}>
      <View style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          pointerEvents={showLock ? 'none' : 'auto'}
          accessibilityElementsHidden={showLock}
          importantForAccessibility={showLock ? 'no-hide-descendants' : 'auto'}
          aria-hidden={showLock}
        >
          {children}
        </View>

        {showLock ? (
          <View
            style={[StyleSheet.absoluteFill, { zIndex: 10, elevation: 10 }]}
            accessibilityViewIsModal
            importantForAccessibility="yes"
          >
            <BlurView
              intensity={45}
              tint={isDark ? 'dark' : 'light'}
              experimentalBlurMethod="dimezisBlurView"
              style={StyleSheet.absoluteFill}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.canvas, opacity: strongScrim ? 0.82 : 0.18 },
              ]}
            />
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: 0.35 }]}
            />
            <Pressable
              accessible={false}
              importantForAccessibility="no"
              style={StyleSheet.absoluteFill}
              onPress={() => undefined}
            />
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              <ScrollView
                contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing['2xl'] }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {prompt}
              </ScrollView>
            </KeyboardAvoidingView>
          </View>
        ) : null}
      </View>
    </BiometricContext.Provider>
  );
}
