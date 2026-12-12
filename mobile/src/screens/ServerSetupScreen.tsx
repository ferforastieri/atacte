import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Input, Logo } from '../components/shared';
import { IconTile } from '../components/shared/IconTile';
import { useServer } from '../contexts/ServerContext';
import { useTheme } from '../contexts/ThemeContext';
import { radii, spacing, typography } from '../theme/tokens';
import { normalizeServerUrl } from '../contexts/ServerContext';
import { clearCloudflareAccess, saveCloudflareAccess } from '../lib/cloudflareAccess';
import { probeAtacteServer } from '../lib/serverProbe';

export default function ServerSetupScreen() {
  const [url, setUrl] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [showAccess, setShowAccess] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { connectToServer } = useServer();
  const { colors } = useTheme();

  const handleConnect = async () => {
    if (isLoading || !url.trim()) return;

    const token = showAccess ? accessToken.trim() : '';
    if (showAccess && !token) {
      setError('Informe o Token do Cloudflare Access.');
      return;
    }

    setError('');
    setIsLoading(true);
    try {
      const normalizedUrl = normalizeServerUrl(url);
      await probeAtacteServer(normalizedUrl, token || undefined);
      if (token) {
        await saveCloudflareAccess({ baseUrl: normalizedUrl, token });
      } else {
        await clearCloudflareAccess();
      }
      await connectToServer(normalizedUrl);
    } catch (connectError) {
      setError(connectError instanceof Error ? connectError.message : 'Informe uma URL válida');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing['2xl'], paddingVertical: spacing['3xl'] }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginBottom: spacing['2xl'] }}>
            <Logo size={72} showText textSize={32} />
          </View>

          <Card>
            <View style={{ alignItems: 'center', marginBottom: spacing.xl }}>
              <IconTile size={54}>
                <Ionicons name="server-outline" size={24} color={colors.primarySoftText} />
              </IconTile>
              <Text style={{ marginTop: spacing.md, fontSize: typography.headline, fontWeight: typography.weights.bold, color: colors.ink, textAlign: 'center' }}>
                Conecte ao seu Atacte
              </Text>
              <Text style={{ marginTop: spacing.sm, fontSize: typography.body, lineHeight: 21, color: colors.inkMuted, textAlign: 'center' }}>
                Digite o endereço do seu servidor para continuar.
              </Text>
            </View>

            {error ? (
              <View
                style={{
                  marginBottom: spacing.lg,
                  padding: spacing.md,
                  borderRadius: radii.md,
                  borderWidth: 1,
                  borderColor: colors.dangerBorder,
                  backgroundColor: colors.dangerSoft,
                }}
                accessibilityRole="alert"
              >
                <Text style={{ fontSize: typography.body, color: colors.dangerText }}>{error}</Text>
              </View>
            ) : null}

            <Input
              label="Endereço do servidor"
              placeholder="atacte.exemplo.com"
              value={url}
              onChangeText={(value) => {
                setUrl(value);
                setError('');
              }}
              keyboardType="url"
              autoCapitalize="none"
              autoComplete="url"
              disabled={isLoading}
              error={error || undefined}
              leftIcon={<Ionicons name="globe-outline" size={19} color={colors.inkSubtle} />}
            />

            <View
              style={{
                borderTopWidth: 1,
                borderTopColor: colors.line,
                paddingTop: spacing.lg,
                marginBottom: spacing.lg,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: typography.body, fontWeight: typography.weights.medium, color: colors.ink }}>
                    Cloudflare Access
                  </Text>
                  <Text style={{ marginTop: 1, fontSize: typography.label, lineHeight: 17, color: colors.inkMuted }}>
                    Opcional. Ative se o servidor está protegido por Service Token.
                  </Text>
                </View>
                <Switch
                  value={showAccess}
                  onValueChange={(value) => {
                    setShowAccess(value);
                    setError('');
                  }}
                  trackColor={{ false: colors.lineStrong, true: colors.primary }}
                  thumbColor={colors.onPrimary}
                  disabled={isLoading}
                />
              </View>

              {showAccess ? (
                <Input
                  label="Token do Cloudflare Access"
                  placeholder="Cole as duas linhas do Service Token"
                  value={accessToken}
                  onChangeText={(value) => {
                    setAccessToken(value);
                    setError('');
                  }}
                  secureTextEntry
                  multiline
                  numberOfLines={3}
                  autoCapitalize="none"
                  disabled={isLoading}
                  helperText="Cole as duas linhas exatamente como o Cloudflare mostra."
                  style={{ marginTop: spacing.lg }}
                  leftIcon={<Ionicons name="key-outline" size={19} color={colors.inkSubtle} />}
                />
              ) : null}
            </View>

            <Button
              title="Conectar"
              onPress={handleConnect}
              loading={isLoading}
              disabled={isLoading || !url.trim()}
              size="lg"
            />
          </Card>

          <Text style={{ marginTop: spacing.xl, fontSize: typography.label, lineHeight: 18, color: colors.inkMuted, textAlign: 'center' }}>
            Você só precisará informar novamente depois de sair.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
