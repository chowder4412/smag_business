import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { businessSignIn } from "@/lib/firebase";
import { DriverRegistrationModal } from "@/components/DriverRegistrationModal";
import { KitchenRegistrationModal } from "@/components/KitchenRegistrationModal";

type AuthPersona = "smag_kitchen" | "other_kitchen" | "driver";

const PERSONA_CONFIG: Record<
  AuthPersona,
  {
    label: string;
    icon: keyof typeof MaterialIcons.glyphMap;
    badge: string;
    title: string;
    subtitle: string;
    accentColor: string;
    defaultEmailPlaceholder: string;
    demoEmail: string;
    demoPass: string;
    demoName: string;
  }
> = {
  smag_kitchen: {
    label: "Smag Kitchen",
    icon: "restaurant",
    badge: "Smag Kitchen Official",
    title: "Smag Kitchen Login",
    subtitle: "Sign in with your Smag Kitchen culinary management credentials.",
    accentColor: "#ff7941",
    defaultEmailPlaceholder: "smagkitchen@smag.com",
    demoEmail: "smagkitchen@smag.com",
    demoPass: "Smag12345!",
    demoName: "Smag Kitchen"
  },
  other_kitchen: {
    label: "Other Kitchen",
    icon: "storefront",
    badge: "Partner Restaurant",
    title: "Other Kitchen Login",
    subtitle: "Sign in to manage your independent partner restaurant (e.g. Chloe's Kitchen).",
    accentColor: "#4caf50",
    defaultEmailPlaceholder: "chloekitchen@smag.com",
    demoEmail: "chloekitchen@smag.com",
    demoPass: "Chloe12345!",
    demoName: "Chloe's Kitchen"
  },
  driver: {
    label: "Driver",
    icon: "delivery-dining",
    badge: "Delivery Logistics",
    title: "Driver Login",
    subtitle: "Sign in to view pickup dispatches, delivery routes, and drop-offs.",
    accentColor: "#f8a91f",
    defaultEmailPlaceholder: "driver@smag.com",
    demoEmail: "driver@smag.com",
    demoPass: "Driver12345!",
    demoName: "Delivery Driver"
  }
};

export default function LoginScreen() {
  const router = useRouter() as { replace: (href: string) => void };
  const [persona, setPersona] = useState<AuthPersona>("smag_kitchen");
  const [showDriverModal, setShowDriverModal] = useState(false);
  const [showKitchenModal, setShowKitchenModal] = useState(false);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.container}>
          {/* Logo & Header */}
          <View style={styles.logoWrap}>
            <View style={styles.logoBadge}>
              <MaterialIcons name="storefront" size={40} color="#1a0d06" />
            </View>
            <Text style={styles.appName}>Smag Business</Text>
            <Text style={styles.appSub}>For drivers, kitchens & partner restaurants</Text>
          </View>

          {/* Role Login Buttons */}
          <View style={styles.tabRow}>
            <TabBtn
              label="Smag Kitchen"
              icon="restaurant"
              active={persona === "smag_kitchen"}
              onPress={() => setPersona("smag_kitchen")}
            />
            <TabBtn
              label="Other Kitchen"
              icon="storefront"
              active={persona === "other_kitchen"}
              onPress={() => setPersona("other_kitchen")}
            />
            <TabBtn
              label="Driver"
              icon="delivery-dining"
              active={persona === "driver"}
              onPress={() => setPersona("driver")}
            />
          </View>

          {/* Core Content Card */}
          <View style={styles.card}>
            <SignInForm
              router={router}
              persona={persona}
              onOpenDriverRegister={() => setShowDriverModal(true)}
              onOpenKitchenRegister={() => setShowKitchenModal(true)}
            />
          </View>
        </View>
      </ScrollView>

      {/* Driver Registration Modal */}
      <DriverRegistrationModal
        visible={showDriverModal}
        onClose={() => setShowDriverModal(false)}
        onSuccess={() => setShowDriverModal(false)}
      />

      {/* Kitchen Partner Registration Modal */}
      <KitchenRegistrationModal
        visible={showKitchenModal}
        onClose={() => setShowKitchenModal(false)}
        onSuccess={() => setShowKitchenModal(false)}
      />
    </SafeAreaView>
  );
}

function TabBtn({
  label,
  icon,
  active,
  onPress
}: {
  label: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.tabBtn, active && styles.tabBtnActive]} onPress={onPress}>
      {icon ? <MaterialIcons name={icon} size={15} color={active ? "#1a0d06" : "#805032"} style={{ marginBottom: 2 }} /> : null}
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const MAX_LOGIN_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 300_000;
const APPLICATION_COOLDOWN_MS = 60_000;

let failedLoginCount = 0;
let loginLockedUntil = 0;

function mapSafeAuthError(err: unknown): string {
  const code = String((err as { code?: string })?.code ?? "");
  if (code === "auth/too-many-requests") {
    return "Too many sign-in attempts. Please wait a few minutes and try again.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error. Check your internet connection and try again.";
  }
  if (code === "auth/user-disabled") {
    return "This account has been disabled. Contact your administrator.";
  }
  // Uniform response prevents staff email enumeration
  return "Invalid email or password.";
}

function SignInForm({
  router,
  persona,
  onOpenDriverRegister,
  onOpenKitchenRegister
}: {
  router: { replace: (href: string) => void };
  persona: AuthPersona;
  onOpenDriverRegister: () => void;
  onOpenKitchenRegister: () => void;
}) {
  const config = PERSONA_CONFIG[persona];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setEmail("");
    setPassword("");
    setError(null);
  }, [persona]);

  async function handleLogin() {
    const now = Date.now();
    if (now < loginLockedUntil) {
      const secs = Math.ceil((loginLockedUntil - now) / 1000);
      setError(`Too many failed attempts. Please wait ${secs}s before trying again.`);
      return;
    }
    if (!email.trim() || !password.trim()) { setError("Email and password are required."); return; }
    setError(null);
    setLoading(true);
    try {
      await businessSignIn(email.trim(), password);
      failedLoginCount = 0;
      loginLockedUntil = 0;
      router.replace("/(app)/home");
    } catch (err: unknown) {
      failedLoginCount += 1;
      if (failedLoginCount >= MAX_LOGIN_ATTEMPTS) {
        const exponent = failedLoginCount - MAX_LOGIN_ATTEMPTS;
        const lockoutMs = Math.min(BASE_LOCKOUT_MS * Math.pow(2, exponent), MAX_LOCKOUT_MS);
        loginLockedUntil = Date.now() + lockoutMs;
      }
      setError(mapSafeAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.form}>
      {/* Persona Header */}
      <View style={styles.personaBadgeRow}>
        <View style={[styles.personaBadge, { borderColor: config.accentColor + "66", backgroundColor: config.accentColor + "15" }]}>
          <MaterialIcons name={config.icon} size={14} color={config.accentColor} />
          <Text style={[styles.personaBadgeText, { color: config.accentColor }]}>{config.badge}</Text>
        </View>
      </View>

      <Text style={styles.formTitle}>{config.title}</Text>
      <Text style={styles.formSub}>{config.subtitle}</Text>

      {/* Auto-fill demo pill */}
      <Pressable
        style={styles.demoFillBtn}
        onPress={() => {
          setEmail(config.demoEmail);
          setPassword(config.demoPass);
          setError(null);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Auto-fill ${config.demoName} demo credentials`}
      >
        <MaterialIcons name="vpn-key" size={13} color="#ffd4bd" />
        <Text style={styles.demoFillText}>Auto-fill {config.demoName} demo account</Text>
      </Pressable>

      <Field
        label="Email"
        value={email}
        onChange={(t) => { setEmail(t); setError(null); }}
        keyboard="email-address"
        placeholder={config.defaultEmailPlaceholder}
        icon="mail-outline"
        maxLength={120}
      />

      <Field
        label="Password"
        value={password}
        onChange={(t) => { setPassword(t); setError(null); }}
        secure
        placeholder="••••••••"
        icon="lock-outline"
        maxLength={128}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        style={[styles.btn, { backgroundColor: config.accentColor }, loading && { opacity: 0.6 }]}
        onPress={handleLogin}
        disabled={loading}
      >
        {loading ? <ActivityIndicator color="#1a0d06" /> : <Text style={[styles.btnText, { color: "#1a0d06" }]}>{`Sign In as ${config.label}`}</Text>}
      </Pressable>

      {persona === "other_kitchen" ? (
        <View style={styles.promptRow}>
          <Text style={styles.promptText}>New partner kitchen?</Text>
          <Pressable onPress={onOpenKitchenRegister}>
            <Text style={styles.promptLink}>Register your restaurant</Text>
          </Pressable>
        </View>
      ) : persona === "driver" ? (
        <View style={styles.promptRow}>
          <Text style={styles.promptText}>New delivery driver?</Text>
          <Pressable onPress={onOpenDriverRegister}>
            <Text style={styles.promptLink}>Apply to deliver with Smag</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.hint}>First time? Use the "Set Up My Account" link from your invite email.</Text>
    </View>
  );
}

function Field({
  label, value, onChange, placeholder, keyboard, secure, caps, multiline, icon, maxLength
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboard?: "email-address" | "phone-pad" | "default";
  secure?: boolean;
  caps?: "none" | "characters" | "words";
  multiline?: boolean;
  icon?: string;
  maxLength?: number;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const isSecureField = Boolean(secure);

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.label, isFocused && styles.labelFocused]}>{label}</Text>
      <View style={[
        styles.inputContainer,
        multiline && { alignItems: "flex-start", paddingTop: 12 },
        isFocused && styles.inputContainerFocused
      ]}>
        {icon && (
          <MaterialIcons
            name={icon as any}
            size={19}
            color={isFocused ? "#ff7941" : "#965936"}
            style={[styles.inputIcon, multiline && { marginTop: 4 }]}
          />
        )}
        <TextInput
          style={[
            styles.input,
            multiline && { minHeight: 80, textAlignVertical: "top" },
            Platform.OS === "web" && ({ outlineStyle: "none", outlineWidth: 0 } as any)
          ]}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#7e4a2b"
          keyboardType={keyboard ?? "default"}
          secureTextEntry={isSecureField && !showPassword}
          autoCapitalize={caps ?? (secure || keyboard === "email-address" ? "none" : "words")}
          multiline={multiline}
          maxLength={maxLength}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
        />
        {isSecureField ? (
          <Pressable
            onPress={() => setShowPassword(p => !p)}
            hitSlop={8}
            style={{ padding: 4 }}
          >
            <MaterialIcons
              name={showPassword ? "visibility" : "visibility-off"}
              size={18}
              color={isFocused ? "#ff7941" : "#805032"}
            />
          </Pressable>
        ) : isFocused && value.length > 0 ? (
          <Pressable
            onPress={() => onChange("")}
            hitSlop={8}
            style={{ padding: 4 }}
          >
            <MaterialIcons name="cancel" size={16} color="#7e4a2b" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1a0d06" },
  scroll: { paddingHorizontal: 16, paddingTop: 32, paddingBottom: 40 },
  container: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    gap: 8,
  },
  logoWrap: { alignItems: "center", marginBottom: 28 },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: "#ff7941",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#ff7941",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
  },
  appName: { color: "#ffd4bd", fontSize: 28, fontWeight: "900", marginTop: 14, letterSpacing: 0.5 },
  appSub: { color: "#6b3a1f", fontSize: 14, marginTop: 4 },

  tabRow: {
    flexDirection: "row",
    backgroundColor: "#2a1508",
    padding: 6,
    borderRadius: 999,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "#3a1e0a",
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBtnActive: {
    backgroundColor: "#ff7941",
    shadowColor: "#ff7941",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  tabText: {
    color: "#805032",
    fontWeight: "800",
    fontSize: 13,
  },
  tabTextActive: {
    color: "#1a0d06",
  },

  card: {
    backgroundColor: "#2a1508",
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: "#3a1e0a",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 10,
  },
  form: { gap: 4 },
  formTitle: { color: "#ffd4bd", fontSize: 22, fontWeight: "900", marginBottom: 6 },
  formSub: { color: "#6b3a1f", fontSize: 13, lineHeight: 20, marginBottom: 20 },
  fieldWrap: { marginBottom: 16 },
  label: { color: "#965936", fontSize: 12, fontWeight: "800", marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.6 },
  labelFocused: { color: "#ff7941" },

  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#160b05",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#331a0b",
    paddingHorizontal: 16,
  },
  inputContainerFocused: {
    borderColor: "#ff7941",
    backgroundColor: "#1f0f07",
    shadowColor: "#ff7941",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
    fontWeight: "500",
    color: "#fff0e6",
    letterSpacing: 0.2,
  },

  error: { color: "#fb5151", fontSize: 13, marginTop: 4, marginBottom: 8 },
  btn: {
    marginTop: 12,
    borderRadius: 999,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  btnText: { fontWeight: "900", fontSize: 16, letterSpacing: 0.5 },
  hint: { marginTop: 18, color: "#543019", fontSize: 12, lineHeight: 18, textAlign: "center" },
  personaBadgeRow: { marginBottom: 10 },
  personaBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  personaBadgeText: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.5 },
  demoFillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#3a1e0a88",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 16,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#4a2810",
  },
  demoFillText: { color: "#ffd4bd", fontSize: 12, fontWeight: "700" },
  promptRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 16 },
  promptText: { color: "#805032", fontSize: 13 },
  promptLink: { color: "#ff7941", fontSize: 13, fontWeight: "800" },
  registerModalSafe: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  registerModalBox: {
    backgroundColor: "#1a0d06",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: "90%",
    padding: 20,
    borderWidth: 1,
    borderColor: "#3a1e0a",
  },
  registerModalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#2a1508",
    marginBottom: 16,
  },
  registerModalTitle: { color: "#ffd4bd", fontSize: 20, fontWeight: "900" },
  modalCloseBtn: { padding: 6 },
});
