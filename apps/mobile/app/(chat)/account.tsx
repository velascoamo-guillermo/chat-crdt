import { useCallback } from "react";
import { View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuthStore } from "../../src/store/auth.store";
import {
  Host,
  Column,
  Row,
  Text,
  Button,
  Icon,
  useUITheme,
  pillButton,
  tintedPillLabel,
} from "../../src/ui";

// Account formSheet: identity summary + logout. Presented as an iOS sheet from
// the chat header's account button (see (chat)/_layout.tsx presentation).
// Identity + logout are @expo/ui islands (SF Symbol on a glass capsule);
// colors come from useUITheme so the sheet follows the system appearance.
export default function AccountScreen() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { bottom } = useSafeAreaInsets();
  const t = useUITheme();
  const router = useRouter();

  // AuthGate (root layout) redirects to /(auth)/login once the token clears,
  // which tears down this sheet — no manual dismiss needed.
  const handleLogout = useCallback(() => {
    logout();
  }, [logout]);

  // dismissTo (not navigate/push): `account` is always presented as a modal
  // (formSheet, see (chat)/_layout.tsx), so leaving it via plain
  // router.navigate() left a stale modal-presentation record behind in
  // react-native-screens' bookkeeping — harmless on its own, but once
  // `[roomId]` became `dangerouslySingular` (see (chat)/_layout.tsx), the
  // next singular-triggered stack reorder (tapping an already-open room
  // from the rooms list) reshuffled that stale entry and hit
  // RNSScreenStackView's "Modally presented controllers are being
  // reshuffled" assertion — a reproducible native crash (verified via a
  // deep link straight to /(chat)/rooms, bypassing this modal, which never
  // crashed). dismissTo() dismisses the modal and lands on `/(chat)/rooms`
  // in one native-aware transition; if `rooms` isn't already in the stack
  // it replaces this screen instead of pushing (see expo-router's
  // dismissTo docs) — same "dedupe on repeat visits" behavior the old
  // comment described, minus the crash.
  const handleRooms = useCallback(() => {
    router.dismissTo("/(chat)/rooms");
  }, [router]);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: t.surface, paddingBottom: bottom + 24 },
      ]}
    >
      <Host
        matchContents={{ horizontal: true, vertical: true }}
        style={styles.identityHost}
      >
        <Column spacing={8} alignment="center">
          <Icon name="person.crop.circle.fill" size={72} color={t.accent} />
          {user?.username ? (
            <Text
              textStyle={{ fontSize: 22, fontWeight: "700", color: t.textPrimary }}
            >
              {user.username}
            </Text>
          ) : null}
          <Text textStyle={{ fontSize: 15, color: t.textSecondary }}>
            {user?.email ?? "Not signed in"}
          </Text>
        </Column>
      </Host>

      <Host matchContents={{ vertical: true }} style={styles.actionsHost}>
        <Column spacing={12}>
          <Button
            variant="text"
            onPress={handleRooms}
            modifiers={pillButton(t.surface)}
          >
            <Row spacing={8} alignment="center">
              <Icon name="bubble.left.and.bubble.right" size={18} color={t.textPrimary} />
              <Text
                textStyle={{ fontSize: 17, fontWeight: "600", color: t.textPrimary }}
              >
                Rooms
              </Text>
            </Row>
          </Button>
          <Button
            variant="text"
            onPress={handleLogout}
            modifiers={pillButton(t.status.offline)}
          >
            <Row spacing={8} alignment="center">
              <Icon
                name="rectangle.portrait.and.arrow.right"
                size={18}
                color={tintedPillLabel(t)}
              />
              <Text
                textStyle={{ fontSize: 17, fontWeight: "600", color: tintedPillLabel(t) }}
              >
                Log out
              </Text>
            </Row>
          </Button>
        </Column>
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 32,
    paddingHorizontal: 24,
    justifyContent: "space-between",
  },
  identityHost: { alignSelf: "center" },
  actionsHost: { alignSelf: "stretch" },
});
