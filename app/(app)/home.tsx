import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useBusinessProfile } from "@/lib/useBusinessProfile";
import { businessSignOut, checkAppVersion } from "@/lib/firebase";
import { getAccessibleWorkspaces, getPrimaryBusinessRoute } from "@/lib/businessAccess";

export default function HomeScreen() {
  const router = useRouter() as { replace: (href: string) => void };
  const { profile, loading, error, retry } = useBusinessProfile();
  const [signingOut, setSigningOut] = useState(false);

  // Version check on mount
  useEffect(() => {
    void checkAppVersion().catch((err: unknown) => {
      Alert.alert("Update Required", (err as Error).message, [
        { text: "OK", onPress: () => void businessSignOut().then(() => router.replace("/(auth)/login")) }
      ]);
    });
  }, [router]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await businessSignOut();
      router.replace("/(auth)/login");
    } finally {
      setSigningOut(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color="#ff7941" size="large" />
          <Text style={styles.loadingText}>Loading your workspace...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !profile) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <MaterialIcons name="error-outline" size={48} color="#fb5151" />
          <Text style={styles.errorTitle}>Access Denied</Text>
          <Text style={styles.errorText}>{error ?? "Profile not found."}</Text>
          <Pressable style={styles.retryBtn} onPress={retry}>
            <Text style={styles.retryText}>Try Again</Text>
          </Pressable>
          <Pressable style={styles.signOutBtn} onPress={handleSignOut} disabled={signingOut}>
            {signingOut ? <ActivityIndicator color="#fb5151" size="small" /> : <Text style={styles.signOutText}>Sign Out</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const workspaces = getAccessibleWorkspaces(profile);
  const primaryRoute = getPrimaryBusinessRoute(profile);
  const primaryWorkspace = workspaces.find((workspace) => workspace.route === primaryRoute) ?? workspaces[0];
  const canEnterWorkspace = workspaces.some((workspace) => workspace.enabled);
  const roleLabel = profile.role === "unknown"
    ? "CUSTOM ACCESS"
    : profile.role.replace("_", " ").toUpperCase();

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content}>
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Welcome back,</Text>
            <Text style={styles.name}>{profile.name}</Text>
          </View>
          <Pressable onPress={handleSignOut} disabled={signingOut}>
            {signingOut
              ? <ActivityIndicator color="#6b3a1f" size="small" />
              : <MaterialIcons name="logout" size={22} color="#6b3a1f" />}
          </Pressable>
        </View>

        <View style={[styles.roleCard, { borderColor: primaryWorkspace?.color ?? "#fb5151" }]}>
          <MaterialIcons name={(primaryWorkspace?.icon ?? "help-outline") as never} size={36} color={primaryWorkspace?.color ?? "#fb5151"} />
          <View style={{ flex: 1 }}>
            <Text style={styles.roleLabel}>Your Role</Text>
            <Text style={styles.roleName}>{roleLabel}</Text>
            <Text style={styles.restaurantName}>
              {profile.restaurantName ?? primaryWorkspace?.description ?? "No business workspace assigned yet"}
            </Text>
          </View>
        </View>

        {!canEnterWorkspace ? <Text style={styles.errorText}>Your role has business access but no active workspace. Contact your admin.</Text> : null}
        {primaryWorkspace ? (
          <Pressable
            style={[styles.enterBtn, { backgroundColor: primaryWorkspace.color }, !primaryWorkspace.enabled && { opacity: 0.5 }]}
            onPress={() => primaryWorkspace.enabled && router.replace(primaryWorkspace.route as never)}
            disabled={!primaryWorkspace.enabled}
          >
            <MaterialIcons name={primaryWorkspace.icon as never} size={22} color="#1a0d06" />
            <Text style={styles.enterBtnText}>{primaryWorkspace.label}</Text>
            <MaterialIcons name="arrow-forward" size={20} color="#1a0d06" />
          </Pressable>
        ) : null}

        <View style={styles.workspaceSection}>
          <Text style={styles.workspaceTitle}>Assigned Workspaces</Text>
          {workspaces.length === 0 ? (
            <Text style={styles.errorText}>No business workspace is currently assigned to this account.</Text>
          ) : (
            workspaces.map((workspace) => (
              <Pressable
                key={workspace.id}
                style={[styles.workspaceCard, { borderColor: workspace.color }, !workspace.enabled && styles.workspaceCardDisabled]}
                onPress={() => workspace.enabled && router.replace(workspace.route as never)}
                disabled={!workspace.enabled}
              >
                <View style={[styles.workspaceIcon, { backgroundColor: `${workspace.color}22` }]}>
                  <MaterialIcons name={workspace.icon as never} size={20} color={workspace.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.workspaceLabel}>{workspace.label}</Text>
                  <Text style={styles.workspaceMeta}>{workspace.enabled ? workspace.description : workspace.blockedReason}</Text>
                </View>
                <MaterialIcons name={workspace.enabled ? "arrow-forward" : "lock-outline"} size={18} color={workspace.color} />
              </Pressable>
            ))
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1a0d06" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  loadingText: { color: "#805032", fontSize: 15, marginTop: 12 },
  errorTitle: { color: "#ffd4bd", fontSize: 22, fontWeight: "900" },
  errorText: { color: "#805032", fontSize: 14, textAlign: "center", lineHeight: 20 },
  retryBtn: { marginTop: 12, backgroundColor: "#2a1508", borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 },
  retryText: { color: "#ff7941", fontWeight: "800" },
  signOutBtn: { marginTop: 16, backgroundColor: "#2a1508", borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 },
  signOutText: { color: "#fb5151", fontWeight: "800" },
  content: { flex: 1, padding: 24, width: "100%", maxWidth: 600, alignSelf: "center" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 32 },
  greeting: { color: "#6b3a1f", fontSize: 14 },
  name: { color: "#ffd4bd", fontSize: 26, fontWeight: "900", marginTop: 2 },
  roleCard: { backgroundColor: "#2a1508", borderRadius: 20, padding: 20, flexDirection: "row", alignItems: "center", gap: 16, borderWidth: 1, marginBottom: 20 },
  roleLabel: { color: "#6b3a1f", fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  roleName: { color: "#ffd4bd", fontSize: 18, fontWeight: "900", marginTop: 2 },
  restaurantName: { color: "#805032", fontSize: 13, marginTop: 2 },
  enterBtn: { borderRadius: 999, paddingVertical: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  enterBtnText: { color: "#1a0d06", fontWeight: "900", fontSize: 17 },
  workspaceSection: { marginTop: 24, gap: 10 },
  workspaceTitle: { color: "#ffd4bd", fontSize: 16, fontWeight: "900" },
  workspaceCard: { backgroundColor: "#2a1508", borderRadius: 18, borderWidth: 1, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  workspaceCardDisabled: { opacity: 0.7 },
  workspaceIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  workspaceLabel: { color: "#ffd4bd", fontSize: 15, fontWeight: "800" },
  workspaceMeta: { color: "#805032", fontSize: 12, marginTop: 2 }
});
