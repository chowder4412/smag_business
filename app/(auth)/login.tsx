import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, FlatList, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { businessSignIn } from "@/lib/firebase";
import { addDoc, collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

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
      <Modal visible={showDriverModal} animationType="slide" transparent onRequestClose={() => setShowDriverModal(false)}>
        <SafeAreaView style={styles.registerModalSafe}>
          <View style={styles.registerModalBox}>
            <View style={styles.registerModalHeader}>
              <Text style={styles.registerModalTitle}>Apply as Driver</Text>
              <Pressable onPress={() => setShowDriverModal(false)} style={styles.modalCloseBtn}>
                <MaterialIcons name="close" size={24} color="#ffd4bd" />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <DriverRegisterForm onSuccess={() => setShowDriverModal(false)} />
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Kitchen Partner Registration Modal */}
      <Modal visible={showKitchenModal} animationType="slide" transparent onRequestClose={() => setShowKitchenModal(false)}>
        <SafeAreaView style={styles.registerModalSafe}>
          <View style={styles.registerModalBox}>
            <View style={styles.registerModalHeader}>
              <Text style={styles.registerModalTitle}>Register Your Restaurant</Text>
              <Pressable onPress={() => setShowKitchenModal(false)} style={styles.modalCloseBtn}>
                <MaterialIcons name="close" size={24} color="#ffd4bd" />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <KitchenRegisterForm onSuccess={() => setShowKitchenModal(false)} />
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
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
let lastDriverSubmitAt = 0;
let lastKitchenSubmitAt = 0;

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

function DriverRegisterForm({ onSuccess }: { onSuccess: () => void }) {
  const [form, setForm] = useState({ name: "", email: "", phone: "", vehicleType: "", vehiclePlate: "", licenseNumber: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successModal, setSuccessModal] = useState(false);

  const set = (key: keyof typeof form) => (val: string) => setForm(p => ({ ...p, [key]: val }));

  async function submit() {
    const now = Date.now();
    if (now - lastDriverSubmitAt < APPLICATION_COOLDOWN_MS) {
      const secs = Math.ceil((APPLICATION_COOLDOWN_MS - (now - lastDriverSubmitAt)) / 1000);
      setError(`Please wait ${secs}s before submitting another application.`);
      return;
    }
    const { name, email, phone, vehicleType, vehiclePlate, licenseNumber } = form;
    if (!name.trim() || !email.trim() || !phone.trim() || !vehicleType.trim() || !vehiclePlate.trim()) {
      setError("All fields except license number are required.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
    if (!/^[+\d][\d\s()-]{6,20}$/.test(phone.trim())) { setError("Enter a valid phone number."); return; }
    setError(null);
    setLoading(true);
    try {
      await addDoc(collection(db, "driver_applications"), {
        name: name.trim().slice(0, 80),
        email: email.trim().toLowerCase().slice(0, 120),
        phone: phone.trim().slice(0, 25),
        vehicleType: vehicleType.trim().slice(0, 40),
        vehiclePlate: vehiclePlate.trim().toUpperCase().slice(0, 20),
        licenseNumber: licenseNumber.trim().slice(0, 40),
        status: "pending",
        appliedAtIso: new Date().toISOString()
      });
      lastDriverSubmitAt = Date.now();
      setSuccessModal(true);
    } catch {
      setError("Unable to submit application right now. Please try again shortly.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>Register as Driver</Text>
      <Text style={styles.formSub}>Apply to deliver for Smag. We'll review and send your login credentials.</Text>
      
      <Field label="Full Name" value={form.name} onChange={set("name")} placeholder="John Doe" icon="person-outline" maxLength={80} />
      <Field label="Email Address" value={form.email} onChange={set("email")} keyboard="email-address" placeholder="john@example.com" icon="mail-outline" maxLength={120} />
      <Field label="Phone Number" value={form.phone} onChange={set("phone")} keyboard="phone-pad" placeholder="+234 801 234 5678" icon="phone-android" maxLength={25} />
      <VehicleSelect label="Vehicle Type" value={form.vehicleType} onSelect={set("vehicleType")} placeholder="Select vehicle type..." icon="directions-bike" />
      <Field label="Vehicle Plate Number" value={form.vehiclePlate} onChange={set("vehiclePlate")} placeholder="ABC-123-XY" caps="characters" icon="local-offer" maxLength={20} />
      <Field label="Driver's License Number (optional)" value={form.licenseNumber} onChange={set("licenseNumber")} placeholder="DL-XXXXXXXX" icon="badge" maxLength={40} />
      
      {error ? <Text style={styles.error}>{error}</Text> : null}
      
      <Pressable style={[styles.btn, { backgroundColor: "#f8a91f" }, loading && { opacity: 0.6 }]} onPress={submit} disabled={loading}>
        {loading ? <ActivityIndicator color="#1a0d06" /> : <Text style={[styles.btnText, { color: "#1a0d06" }]}>Submit Driver Application</Text>}
      </Pressable>

      {successModal && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setSuccessModal(false);
            onSuccess();
          }}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={[styles.modalHeader, { borderBottomWidth: 0, paddingBottom: 0, justifyContent: "center" }]}>
                <Text style={[styles.modalTitle, { textAlign: "center" }]}>Application Submitted! 🎉</Text>
              </View>
              <View style={{ padding: 20, alignItems: "center" }}>
                <Text style={styles.successMessage}>
                  Your driver application has been received. You'll get an email with your login credentials once approved by our team.
                </Text>
                <Pressable
                  style={[styles.btn, { backgroundColor: "#ff7941", marginTop: 20, width: "100%" }]}
                  onPress={() => {
                    setSuccessModal(false);
                    onSuccess();
                  }}
                >
                  <Text style={[styles.btnText, { color: "#1a0d06" }]}>Got it!</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

function KitchenRegisterForm({ onSuccess }: { onSuccess: () => void }) {
  const [form, setForm] = useState({
    businessName: "", ownerName: "", email: "", phone: "",
    address: "", cuisine: "", description: "", openingHours: ""
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successModal, setSuccessModal] = useState(false);

  const set = (key: keyof typeof form) => (val: string) => setForm(p => ({ ...p, [key]: val }));

  async function submit() {
    const now = Date.now();
    if (now - lastKitchenSubmitAt < APPLICATION_COOLDOWN_MS) {
      const secs = Math.ceil((APPLICATION_COOLDOWN_MS - (now - lastKitchenSubmitAt)) / 1000);
      setError(`Please wait ${secs}s before submitting another application.`);
      return;
    }
    const { businessName, ownerName, email, phone, address, cuisine } = form;
    if (!businessName.trim() || !ownerName.trim() || !email.trim() || !phone.trim() || !address.trim() || !cuisine.trim()) {
      setError("Business name, owner name, email, phone, address, and cuisine are required.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
    if (!/^[+\d][\d\s()-]{6,20}$/.test(phone.trim())) { setError("Enter a valid phone number."); return; }
    setError(null);
    setLoading(true);
    try {
      await addDoc(collection(db, "kitchen_applications"), {
        businessName: businessName.trim().slice(0, 100),
        ownerName: ownerName.trim().slice(0, 80),
        email: email.trim().toLowerCase().slice(0, 120),
        phone: phone.trim().slice(0, 25),
        address: address.trim().slice(0, 200),
        cuisine: cuisine.trim().slice(0, 80),
        description: form.description.trim().slice(0, 500),
        openingHours: form.openingHours.trim().slice(0, 100),
        status: "pending",
        appliedAtIso: new Date().toISOString()
      });
      lastKitchenSubmitAt = Date.now();
      setSuccessModal(true);
    } catch {
      setError("Unable to submit application right now. Please try again shortly.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>Register Your Kitchen</Text>
      <Text style={styles.formSub}>Apply to list your restaurant on Smag. Once approved, you can add your menu and start receiving orders.</Text>
      
      <Field label="Business / Restaurant Name" value={form.businessName} onChange={set("businessName")} placeholder="The Gourmet Kitchen" icon="storefront" maxLength={100} />
      <Field label="Owner Full Name" value={form.ownerName} onChange={set("ownerName")} placeholder="Jane Smith" icon="person-outline" maxLength={80} />
      <Field label="Business Email" value={form.email} onChange={set("email")} keyboard="email-address" placeholder="hello@yourkitchen.com" icon="mail-outline" maxLength={120} />
      <Field label="Phone Number" value={form.phone} onChange={set("phone")} keyboard="phone-pad" placeholder="+234 801 234 5678" icon="phone-android" maxLength={25} />
      <Field label="Restaurant Address" value={form.address} onChange={set("address")} placeholder="123 Main Street, Lagos" icon="place" maxLength={200} />
      <Field label="Cuisine Type" value={form.cuisine} onChange={set("cuisine")} placeholder="Nigerian / Italian / Fast Food" icon="restaurant" maxLength={80} />
      <Field label="Opening Hours (optional)" value={form.openingHours} onChange={set("openingHours")} placeholder="Mon-Fri 9am-10pm" icon="access-time" maxLength={100} />
      <Field label="Brief Description (optional)" value={form.description} onChange={set("description")} placeholder="What makes your kitchen special?" multiline icon="description" maxLength={500} />
      
      {error ? <Text style={styles.error}>{error}</Text> : null}
      
      <Pressable style={[styles.btn, { backgroundColor: "#4caf50" }, loading && { opacity: 0.6 }]} onPress={submit} disabled={loading}>
        {loading ? <ActivityIndicator color="#1a0d06" /> : <Text style={[styles.btnText, { color: "#1a0d06" }]}>Submit Kitchen Application</Text>}
      </Pressable>

      {successModal && (
        <Modal
          visible={true}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setSuccessModal(false);
            onSuccess();
          }}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={[styles.modalHeader, { borderBottomWidth: 0, paddingBottom: 0, justifyContent: "center" }]}>
                <Text style={[styles.modalTitle, { textAlign: "center" }]}>Application Submitted! 🎉</Text>
              </View>
              <View style={{ padding: 20, alignItems: "center" }}>
                <Text style={styles.successMessage}>
                  Your kitchen application has been received. Our team will review it and send your login credentials once approved.
                </Text>
                <Pressable
                  style={[styles.btn, { backgroundColor: "#ff7941", marginTop: 20, width: "100%" }]}
                  onPress={() => {
                    setSuccessModal(false);
                    onSuccess();
                  }}
                >
                  <Text style={[styles.btnText, { color: "#1a0d06" }]}>Got it!</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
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

function VehicleSelect({
  label, value, onSelect, placeholder, icon
}: {
  label: string;
  value: string;
  onSelect: (v: string) => void;
  placeholder?: string;
  icon?: string;
}) {
  const [modalVisible, setModalVisible] = useState(false);
  const vehicles = [
    "Honda CG125",
    "Honda ACE 125",
    "Honda CB125",
    "Bajaj Boxer BM100",
    "Bajaj Boxer 100",
    "Bajaj Boxer 150",
    "Bajaj Pulsar 150",
    "TVS HLX 125",
    "TVS HLX+ KS",
    "TVS HLX+ ES",
    "TVS Star HLX",
    "Car",
    "Bicycle",
    "Other"
  ];

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.label, modalVisible && styles.labelFocused]}>{label}</Text>
      <Pressable 
        style={[styles.inputContainer, modalVisible && styles.inputContainerFocused]} 
        onPress={() => setModalVisible(true)}
      >
        {icon && (
          <MaterialIcons 
            name={icon as any} 
            size={19} 
            color={modalVisible ? "#ff7941" : "#965936"} 
            style={styles.inputIcon} 
          />
        )}
        <Text style={[styles.selectText, !value && { color: "#7e4a2b" }]}>
          {value || placeholder}
        </Text>
        <MaterialIcons 
          name="arrow-drop-down" 
          size={24} 
          color={modalVisible ? "#ff7941" : "#965936"} 
          style={{ marginLeft: "auto" }} 
        />
      </Pressable>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setModalVisible(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Vehicle Type</Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <MaterialIcons name="close" size={24} color="#ffd4bd" />
              </Pressable>
            </View>
            <FlatList
              data={vehicles}
              keyExtractor={(item) => item}
              contentContainerStyle={styles.modalList}
              renderItem={({ item }) => (
                <Pressable
                  style={[
                    styles.modalOption,
                    value === item && styles.modalOptionActive
                  ]}
                  onPress={() => {
                    onSelect(item);
                    setModalVisible(false);
                  }}
                >
                  <Text style={[
                    styles.modalOptionText,
                    value === item && styles.modalOptionTextActive
                  ]}>
                    {item}
                  </Text>
                  {value === item && (
                    <MaterialIcons name="check" size={18} color="#ff7941" />
                  )}
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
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
  selectText: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
    fontWeight: "500",
    color: "#fff0e6",
    letterSpacing: 0.2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalContent: {
    backgroundColor: "#2a1508",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#3a1e0a",
    width: "100%",
    maxWidth: 400,
    maxHeight: "75%",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#3a1e0a",
  },
  modalTitle: {
    color: "#ffd4bd",
    fontSize: 18,
    fontWeight: "900",
  },
  modalList: {
    padding: 12,
  },
  modalOption: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    marginBottom: 6,
    backgroundColor: "#1a0d06",
    borderWidth: 1,
    borderColor: "#3a1e0a",
  },
  modalOptionActive: {
    borderColor: "#ff7941",
    backgroundColor: "#ff794110",
  },
  modalOptionText: {
    color: "#ffd4bd",
    fontSize: 14,
    fontWeight: "700",
  },
  modalOptionTextActive: {
    color: "#ff7941",
    fontWeight: "800",
  },
  successMessage: {
    color: "#ffd4bd",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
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
