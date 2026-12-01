import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { businessSignOut } from "@/lib/firebase";
import { useBusinessProfile } from "@/lib/useBusinessProfile";
import { hasBusinessPermission } from "@/lib/businessAccess";

type Props = {
  permission: string;
  requireRestaurant?: boolean;
  children: ReactNode;
};

export function BusinessAccessGuard({ permission, requireRestaurant, children }: Props) {
  const router = useRouter() as { replace: (href: string) => void };
  const { profile, loading, error } = useBusinessProfile();

  const hasPermission = hasBusinessPermission(profile?.permissions, permission);
  const hasRestaurantContext = !requireRestaurant || Boolean(profile?.restaurantId);
  const allowed = hasPermission && hasRestaurantContext;

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color="#ff7941" size="large" />
          <Text style={styles.muted}>Loading your workspace...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !allowed) {
    const isPending = Boolean(error?.toLowerCase().includes("pending"));
    const message = error
      ?? (!hasPermission
        ? "This business workspace is not assigned to your role."
        : "This workspace needs a restaurant assignment before it can be used.");
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <MaterialIcons
            name={isPending ? "hourglass-top" : "lock-outline"}
            size={48}
            color={isPending ? "#f8a91f" : "#fb5151"}
          />
          <Text style={[styles.title, isPending && { color: "#ffd4bd" }]}>
            {isPending ? "Application Pending" : "Access Denied"}
          </Text>
          <Text style={styles.muted}>{message}</Text>
          <Pressable
            style={[styles.button, isPending && { backgroundColor: "#2b1b0b" }]}
            onPress={() => { void businessSignOut().then(() => router.replace("/(auth)/login")); }}
          >
            <Text style={[styles.buttonText, isPending && { color: "#f8a91f" }]}>
              {isPending ? "Back to Login" : "Sign Out"}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1a0d06" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  title: { color: "#ffd4bd", fontSize: 22, fontWeight: "900" },
  muted: { color: "#805032", fontSize: 14, textAlign: "center", lineHeight: 20 },
  button: { marginTop: 16, backgroundColor: "#2a1508", borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 },
  buttonText: { color: "#fb5151", fontWeight: "800" }
});
