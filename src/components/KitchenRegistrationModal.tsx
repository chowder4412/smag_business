import { MaterialIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { doc, setDoc } from "firebase/firestore";
import { businessSignOut, businessSignUp, db, uploadKycFile } from "@/lib/firebase";
import {
  CAC_TYPES,
  CUISINE_TYPES,
  NIGERIAN_BANKS,
  NIGERIAN_STATES,
  validateNIN,
  validateNUBAN,
  validateNigerianPhone,
  validateTIN
} from "@/lib/nigerianStandards";
import {
  DocumentUploadCard,
  OptionPicker,
  StepBar
} from "./RegistrationComponents";

const STEPS = ["Corporate", "Location", "Food Safety", "Documents"];
const APPLICATION_COOLDOWN_MS = 60_000;
let lastKitchenSubmitAt = 0;

export function KitchenRegistrationModal({
  visible,
  onClose,
  onSuccess
}: {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successTrackingId, setSuccessTrackingId] = useState<string | null>(null);

  // Form State
  const [form, setForm] = useState({
    // Step 1: Corporate
    businessName: "",
    cacType: CAC_TYPES[0],
    cacNumber: "",
    tin: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",

    // Step 2: Location & Operations
    address: "",
    cityLga: "",
    state: "Lagos",
    landmark: "",
    cuisine: CUISINE_TYPES[0],
    operatingHours: "Mon - Sat: 8:00 AM - 10:00 PM",
    prepTimeMinutes: "25-35 mins",
    description: "",

    // Step 3: Food Safety & KYC & Banking
    ownerName: "",
    ownerNin: "",
    ownerPhone: "",
    foodSafetyCertNumber: "",
    settlementBank: "Guaranty Trust Bank (GTBank)",
    settlementAccountNumber: "",
    settlementAccountName: ""
  });

  // Documents
  const [docs, setDocs] = useState<{
    cacCert: { uri: string | null; name: string | null };
    foodSafetyCert: { uri: string | null; name: string | null };
    utilityBill: { uri: string | null; name: string | null };
    storefrontPhoto: { uri: string | null; name: string | null };
  }>({
    cacCert: { uri: null, name: null },
    foodSafetyCert: { uri: null, name: null },
    utilityBill: { uri: null, name: null },
    storefrontPhoto: { uri: null, name: null }
  });

  const [complianceAccepted, setComplianceAccepted] = useState(false);

  const set = (key: keyof typeof form) => (val: string) => {
    setError(null);
    setForm((p) => ({ ...p, [key]: val }));
  };

  const setDocItem = (
    key: keyof typeof docs,
    uri: string | null,
    name: string | null
  ) => {
    setDocs((p) => ({ ...p, [key]: { uri, name } }));
  };

  function validateStep(s: number): boolean {
    setError(null);
    if (s === 1) {
      if (!form.businessName.trim() || form.businessName.trim().length < 3) {
        setError("Enter registered business / restaurant trade name.");
        return false;
      }
      if (!form.cacNumber.trim() || form.cacNumber.trim().length < 5) {
        setError("Enter valid CAC Registration Number (e.g. BN-1234567 or RC-1234567).");
        return false;
      }
      if (form.tin.trim() && !validateTIN(form.tin)) {
        setError("Tax Identification Number (TIN) must be 8-12 digits.");
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        setError("Enter valid official restaurant email address.");
        return false;
      }
      if (form.password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return false;
      }
      if (form.password !== form.confirmPassword) {
        setError("Passwords do not match.");
        return false;
      }
      if (!validateNigerianPhone(form.phone)) {
        setError("Enter a valid Nigerian phone number for your restaurant.");
        return false;
      }
      return true;
    }

    if (s === 2) {
      if (!form.address.trim() || form.address.trim().length < 6) {
        setError("Physical restaurant address is required.");
        return false;
      }
      if (!form.cityLga.trim()) {
        setError("City / Local Government Area (LGA) is required.");
        return false;
      }
      if (!form.cuisine) {
        setError("Select your primary cuisine category.");
        return false;
      }
      return true;
    }

    if (s === 3) {
      if (!form.ownerName.trim() || form.ownerName.trim().length < 3) {
        setError("Enter legal full name of Managing Director / Proprietor.");
        return false;
      }
      if (!validateNIN(form.ownerNin)) {
        setError("Proprietor / Director NIN must be strictly 11 digits.");
        return false;
      }
      if (!validateNigerianPhone(form.ownerPhone)) {
        setError("Enter valid contact phone number for Proprietor / Director.");
        return false;
      }
      if (!form.foodSafetyCertNumber.trim()) {
        setError("Enter Food Safety / Food Handler's Hygiene Certificate Number.");
        return false;
      }
      if (!form.settlementBank) {
        setError("Select your merchant settlement bank.");
        return false;
      }
      if (!validateNUBAN(form.settlementAccountNumber)) {
        setError("Settlement account number must be strictly 10 digits (CBN NUBAN format).");
        return false;
      }
      if (!form.settlementAccountName.trim() || form.settlementAccountName.trim().length < 3) {
        setError("Settlement account name is required and should match your CAC business entity.");
        return false;
      }
      return true;
    }

    if (s === 4) {
      if (!complianceAccepted) {
        setError("You must certify compliance with Nigerian Food Safety, Hygiene and CAC regulations.");
        return false;
      }
      return true;
    }

    return true;
  }

  function handleNext() {
    if (validateStep(step)) {
      setStep((p) => p + 1);
    }
  }

  function handlePrev() {
    setError(null);
    setStep((p) => Math.max(1, p - 1));
  }

  async function handleSubmit() {
    if (!validateStep(4)) return;

    const now = Date.now();
    if (now - lastKitchenSubmitAt < APPLICATION_COOLDOWN_MS) {
      const secs = Math.ceil((APPLICATION_COOLDOWN_MS - (now - lastKitchenSubmitAt)) / 1000);
      setError(`Please wait ${secs}s before submitting another application.`);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Create account in Firebase Auth
      const user = await businessSignUp(form.email.trim(), form.password);

      // 2. Upload statutory KYC documents
      const uploadDocSafe = async (uri: string | null, docType: string) => {
        if (!uri) return "";
        try {
          const path = `kyc_documents/${user.uid}/kitchen_${docType}_${Date.now()}.jpg`;
          return await uploadKycFile(uri, path);
        } catch (e) {
          console.warn(`Doc upload fallback for ${docType}:`, e);
          return "attached_local_file";
        }
      };

      const [cacCertUrl, foodSafetyUrl, utilityBillUrl, storefrontPhotoUrl] = await Promise.all([
        uploadDocSafe(docs.cacCert.uri, "cac_cert"),
        uploadDocSafe(docs.foodSafetyCert.uri, "food_safety"),
        uploadDocSafe(docs.utilityBill.uri, "utility_bill"),
        uploadDocSafe(docs.storefrontPhoto.uri, "storefront")
      ]);

      // 3. Write official regulatory record to Firestore
      await setDoc(doc(db, "kitchen_applications", user.uid), {
        uid: user.uid,
        businessName: form.businessName.trim().slice(0, 100),
        cacType: form.cacType,
        cacNumber: form.cacNumber.trim().toUpperCase().slice(0, 40),
        tin: form.tin.trim().slice(0, 20),
        email: form.email.trim().toLowerCase().slice(0, 120),
        phone: form.phone.trim().slice(0, 25),
        address: form.address.trim().slice(0, 200),
        cityLga: form.cityLga.trim().slice(0, 80),
        state: form.state,
        landmark: form.landmark.trim().slice(0, 100),
        cuisine: form.cuisine,
        operatingHours: form.operatingHours.trim().slice(0, 100),
        prepTimeMinutes: form.prepTimeMinutes.trim().slice(0, 40),
        description: form.description.trim().slice(0, 500),
        ownerName: form.ownerName.trim().slice(0, 100),
        ownerNin: form.ownerNin.trim(),
        ownerPhone: form.ownerPhone.trim().slice(0, 25),
        foodSafetyCertNumber: form.foodSafetyCertNumber.trim().slice(0, 60),
        settlementBank: form.settlementBank,
        settlementAccountNumber: form.settlementAccountNumber.trim().slice(0, 10),
        settlementAccountName: form.settlementAccountName.trim().slice(0, 100),
        documents: {
          cacCertUrl: cacCertUrl || null,
          foodSafetyUrl: foodSafetyUrl || null,
          utilityBillUrl: utilityBillUrl || null,
          storefrontPhotoUrl: storefrontPhotoUrl || null
        },
        cacCertDocUrl: cacCertUrl || null,
        foodSafetyDocUrl: foodSafetyUrl || null,
        utilityBillDocUrl: utilityBillUrl || null,
        storefrontPhotoDocUrl: storefrontPhotoUrl || null,
        regulatoryStandard: "CAC_NAFDAC_LGA_NIGERIA_V1",
        status: "pending",
        appliedAtIso: new Date().toISOString()
      });

      // 4. Sign out so unapproved user awaits verification
      await businessSignOut();
      lastKitchenSubmitAt = Date.now();
      setSuccessTrackingId(`SMAG-REST-${user.uid.slice(0, 6).toUpperCase()}`);
    } catch (err: unknown) {
      const code = String((err as { code?: string })?.code ?? "");
      if (code === "auth/email-already-in-use") {
        setError("An account with this email already exists. Try signing in or contact support.");
      } else if (code === "auth/weak-password") {
        setError("Password should be at least 8 characters long.");
      } else {
        setError((err as Error).message || "Unable to submit application right now. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <SafeAreaView style={styles.modalSafe}>
        <View style={styles.modalBox}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <View>
              <View style={styles.govBadge}>
                <MaterialIcons name="verified" size={13} color="#4caf50" />
                <Text style={styles.govBadgeText}>Partner Restaurant Onboarding · Nigeria</Text>
              </View>
              <Text style={styles.modalMainTitle}>Restaurant Merchant Application</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}>
              <MaterialIcons name="close" size={24} color="#ffd4bd" />
            </Pressable>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
            {/* Step Progress Bar */}
            <StepBar currentStep={step} totalSteps={4} steps={STEPS} />

            {/* Error Banner */}
            {error ? (
              <View style={styles.errorBox}>
                <MaterialIcons name="error-outline" size={18} color="#fb5151" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* STEP 1: CORPORATE CAC */}
            {step === 1 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>CAC Corporate Registration & Security</Text>
                <Text style={styles.sectionSub}>Registered business entity details under the Companies and Allied Matters Act (CAMA).</Text>

                <InputField label="Registered Business / Restaurant Name" value={form.businessName} onChange={set("businessName")} placeholder="e.g. Mama Put Gourmet Kitchen" icon="storefront" maxLength={100} />

                <OptionPicker label="CAC Registration Type" value={form.cacType} options={CAC_TYPES} icon="domain" onSelect={set("cacType")} />

                <InputField label="CAC Registration Number (BN or RC)" value={form.cacNumber} onChange={set("cacNumber")} placeholder="e.g. BN-3849102 or RC-1928374" caps="characters" icon="receipt-long" maxLength={40} />
                <InputField label="Tax Identification Number (TIN / JTB TIN)" value={form.tin} onChange={set("tin")} placeholder="e.g. 23849102-0001 (optional/required)" keyboard="phone-pad" icon="tag" maxLength={20} />
                <InputField label="Official Business Email" value={form.email} onChange={set("email")} placeholder="orders@yourkitchen.com" keyboard="email-address" icon="mail-outline" maxLength={120} />
                <InputField label="Password" value={form.password} onChange={set("password")} placeholder="At least 8 characters" secure icon="lock-outline" maxLength={128} />
                <InputField label="Confirm Password" value={form.confirmPassword} onChange={set("confirmPassword")} placeholder="Re-enter password" secure icon="lock-outline" maxLength={128} />
                <InputField label="Restaurant Contact Phone" value={form.phone} onChange={set("phone")} placeholder="08012345678 or +234..." keyboard="phone-pad" icon="phone-android" maxLength={20} />
              </View>
            )}

            {/* STEP 2: LOCATION & OPERATIONS */}
            {step === 2 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>Restaurant Location & Kitchen Operations</Text>
                <Text style={styles.sectionSub}>Physical location for dispatch pickups and delivery scheduling.</Text>

                <InputField label="Physical Restaurant Address" value={form.address} onChange={set("address")} placeholder="Plot/No, Street Name, District" icon="place" maxLength={200} />
                <InputField label="City / Local Government Area (LGA)" value={form.cityLga} onChange={set("cityLga")} placeholder="e.g. Ikeja, Eti-Osa, Surulere, Abuja Municipal" icon="location-city" maxLength={80} />

                <OptionPicker label="State of Operation" value={form.state} options={NIGERIAN_STATES} icon="map" onSelect={set("state")} />

                <InputField label="Closest Landmark / Junction (for Couriers)" value={form.landmark} onChange={set("landmark")} placeholder="e.g. Opposite Palms Mall, Admiralty Junction" icon="navigation" maxLength={100} />

                <OptionPicker label="Primary Cuisine Category" value={form.cuisine} options={CUISINE_TYPES} icon="restaurant-menu" onSelect={set("cuisine")} />

                <InputField label="Operating Schedule" value={form.operatingHours} onChange={set("operatingHours")} placeholder="Mon - Sat: 8:00 AM - 10:00 PM" icon="access-time" maxLength={100} />
                <InputField label="Estimated Order Prep Time" value={form.prepTimeMinutes} onChange={set("prepTimeMinutes")} placeholder="e.g. 25-35 mins" icon="timer" maxLength={40} />
                <InputField label="Brief Kitchen Description (optional)" value={form.description} onChange={set("description")} placeholder="Describe signature dishes and specialties" icon="description" multiline maxLength={500} />
              </View>
            )}

            {/* STEP 3: FOOD SAFETY & BANKING */}
            {step === 3 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>Food Hygiene, Owner KYC & Settlement Account</Text>
                <Text style={styles.sectionSub}>Statutory compliance for food safety and merchant payout disbursement.</Text>

                <InputField label="Proprietor / Managing Director Legal Name" value={form.ownerName} onChange={set("ownerName")} placeholder="e.g. Dr. Ngozi Folashade Bello" icon="person-outline" maxLength={100} />
                <InputField label="Proprietor National ID Number (NIN)" value={form.ownerNin} onChange={set("ownerNin")} placeholder="11 digits (e.g. 12345678901)" keyboard="phone-pad" icon="badge" maxLength={11} />
                <InputField label="Proprietor Direct Phone" value={form.ownerPhone} onChange={set("ownerPhone")} placeholder="+234 803 123 4567" keyboard="phone-pad" icon="phone-in-talk" maxLength={20} />
                <InputField label="Food Safety / Hygiene Certificate Number" value={form.foodSafetyCertNumber} onChange={set("foodSafetyCertNumber")} placeholder="e.g. MOH/LGA/FHC-94821" caps="characters" icon="health-and-safety" maxLength={60} />

                <View style={styles.divider} />
                <Text style={styles.subsectionTitle}>Merchant Settlement Bank Account (CBN NUBAN)</Text>

                <OptionPicker label="Settlement Bank Name" value={form.settlementBank} options={NIGERIAN_BANKS} icon="account-balance" onSelect={set("settlementBank")} />

                <InputField label="Merchant NUBAN Account (10 Digits)" value={form.settlementAccountNumber} onChange={set("settlementAccountNumber")} placeholder="10 digits account number" keyboard="phone-pad" icon="credit-card" maxLength={10} />
                <InputField label="Account Name (Must Match CAC / Business Name)" value={form.settlementAccountName} onChange={set("settlementAccountName")} placeholder="e.g. Mama Put Kitchen Enterprises" icon="account-circle" maxLength={100} />
              </View>
            )}

            {/* STEP 4: STATUTORY DOCUMENTS */}
            {step === 4 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>Statutory Compliance Document Uploads</Text>
                <Text style={styles.sectionSub}>Upload clear copies of verified business and hygiene credentials.</Text>

                <DocumentUploadCard
                  title="CAC Certificate of Registration"
                  standardBadge="CAMA Mandate"
                  description="Certificate of Incorporation or Business Name Registration Certificate issued by CAC."
                  uri={docs.cacCert.uri}
                  fileName={docs.cacCert.name || undefined}
                  onChange={(uri, name) => setDocItem("cacCert", uri, name)}
                />

                <DocumentUploadCard
                  title="Food Safety / Hygiene Clearance Certificate"
                  standardBadge="MOH / LGA Certified"
                  description="Valid Food Handler's Hygiene Certificate or LGA Environmental Health Clearance."
                  uri={docs.foodSafetyCert.uri}
                  fileName={docs.foodSafetyCert.name || undefined}
                  onChange={(uri, name) => setDocItem("foodSafetyCert", uri, name)}
                />

                <DocumentUploadCard
                  title="Proof of Restaurant Address (Utility Bill)"
                  standardBadge="EKEDC/IKEDC/AEDC"
                  description="Recent electricity, waste, or commercial water bill for the kitchen premises (within 3 months)."
                  uri={docs.utilityBill.uri}
                  fileName={docs.utilityBill.name || undefined}
                  onChange={(uri, name) => setDocItem("utilityBill", uri, name)}
                />

                <DocumentUploadCard
                  title="Storefront Signage / Commercial Kitchen Photo"
                  standardBadge="Physical Premises"
                  description="Clear photo of the restaurant exterior signage or food preparation kitchen area."
                  uri={docs.storefrontPhoto.uri}
                  fileName={docs.storefrontPhoto.name || undefined}
                  onChange={(uri, name) => setDocItem("storefrontPhoto", uri, name)}
                />

                <Pressable style={styles.checkRow} onPress={() => setComplianceAccepted(!complianceAccepted)}>
                  <MaterialIcons name={complianceAccepted ? "check-box" : "check-box-outline-blank"} size={22} color={complianceAccepted ? "#4caf50" : "#805032"} />
                  <Text style={styles.checkText}>
                    I certify that this restaurant operates in strict adherence to Nigerian Food Hygiene Standards, NAFDAC regulations, and local health sanitation guidelines.
                  </Text>
                </Pressable>
              </View>
            )}

            {/* Step Navigation Buttons */}
            <View style={styles.navRow}>
              {step > 1 ? (
                <Pressable style={styles.backBtn} onPress={handlePrev} disabled={loading}>
                  <MaterialIcons name="chevron-left" size={20} color="#ffd4bd" />
                  <Text style={styles.backBtnText}>Back</Text>
                </Pressable>
              ) : <View style={{ flex: 1 }} />}

              {step < 4 ? (
                <Pressable style={styles.nextBtn} onPress={handleNext}>
                  <Text style={styles.nextBtnText}>Continue</Text>
                  <MaterialIcons name="chevron-right" size={20} color="#1a0d06" />
                </Pressable>
              ) : (
                <Pressable style={[styles.submitBtn, loading && { opacity: 0.6 }]} onPress={handleSubmit} disabled={loading}>
                  {loading ? <ActivityIndicator color="#1a0d06" /> : <Text style={styles.submitBtnText}>Submit Restaurant Application</Text>}
                </Pressable>
              )}
            </View>
          </ScrollView>
        </View>

        {/* Success Modal */}
        {successTrackingId && (
          <Modal visible={true} transparent animationType="fade">
            <View style={styles.successOverlay}>
              <View style={styles.successCard}>
                <View style={styles.successBadgeCircle}>
                  <MaterialIcons name="restaurant" size={44} color="#4caf50" />
                </View>
                <Text style={styles.successTitle}>Application Submitted! 🇳🇬</Text>
                <Text style={styles.trackingPill}>Reference: {successTrackingId}</Text>
                <Text style={styles.successDesc}>
                  Your restaurant registration has been received by our commercial onboarding board. We verify CAC credentials and food hygiene permits within 24 hours. Upon approval, you can log in directly with your email and password to upload your menu dishes and start receiving orders.
                </Text>

                <Pressable
                  style={styles.doneBtn}
                  onPress={() => {
                    setSuccessTrackingId(null);
                    onSuccess();
                    onClose();
                  }}
                >
                  <Text style={styles.doneBtnText}>Return to Login</Text>
                </Pressable>
              </View>
            </View>
          </Modal>
        )}
      </SafeAreaView>
    </Modal>
  );
}

function InputField({
  label,
  value,
  onChange,
  placeholder,
  keyboard,
  secure,
  caps,
  icon,
  maxLength,
  multiline
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboard?: "email-address" | "phone-pad" | "default";
  secure?: boolean;
  caps?: "none" | "characters" | "words";
  icon?: keyof typeof MaterialIcons.glyphMap;
  maxLength?: number;
  multiline?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [showPass, setShowPass] = useState(false);

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, focused && styles.fieldLabelFocused]}>{label}</Text>
      <View style={[styles.inputBox, multiline && { alignItems: "flex-start", paddingTop: 10 }, focused && styles.inputBoxFocused]}>
        {icon && <MaterialIcons name={icon} size={19} color={focused ? "#4caf50" : "#965936"} style={[{ marginRight: 10 }, multiline && { marginTop: 4 }]} />}
        <TextInput
          style={[styles.inputControl, multiline && { minHeight: 70, textAlignVertical: "top" }, Platform.OS === "web" && ({ outlineStyle: "none" } as any)]}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#7e4a2b"
          keyboardType={keyboard ?? "default"}
          secureTextEntry={Boolean(secure) && !showPass}
          autoCapitalize={caps ?? (secure || keyboard === "email-address" ? "none" : "words")}
          maxLength={maxLength}
          multiline={multiline}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {secure ? (
          <Pressable onPress={() => setShowPass(!showPass)} hitSlop={8}>
            <MaterialIcons name={showPass ? "visibility" : "visibility-off"} size={18} color="#965936" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  modalSafe: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", justifyContent: "flex-end" },
  modalBox: {
    backgroundColor: "#160b05",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: "94%",
    padding: 20,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#2a1508",
    marginBottom: 16
  },
  govBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#4caf5015",
    borderColor: "#4caf5055",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: "flex-start",
    marginBottom: 6
  },
  govBadgeText: { fontSize: 10, fontWeight: "800", color: "#4caf50", textTransform: "uppercase" },
  modalMainTitle: { color: "#ffd4bd", fontSize: 20, fontWeight: "900" },
  closeBtn: { padding: 4 },

  formSection: { gap: 4 },
  sectionHeader: { color: "#ffd4bd", fontSize: 17, fontWeight: "800", marginBottom: 2 },
  sectionSub: { color: "#805032", fontSize: 12, lineHeight: 18, marginBottom: 14 },
  subsectionTitle: { color: "#ffd4bd", fontSize: 14, fontWeight: "800", marginTop: 10, marginBottom: 10 },
  divider: { height: 1, backgroundColor: "#2a1508", marginVertical: 12 },

  fieldWrap: { marginBottom: 14 },
  fieldLabel: { color: "#965936", fontSize: 11, fontWeight: "800", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 },
  fieldLabelFocused: { color: "#4caf50" },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1f0f07",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#331a0b",
    paddingHorizontal: 14,
    minHeight: 48
  },
  inputBoxFocused: { borderColor: "#4caf50", backgroundColor: "#152618" },
  inputControl: { flex: 1, paddingVertical: 12, fontSize: 14, color: "#fff0e6", fontWeight: "500" },

  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#3a1010",
    borderColor: "#fb515155",
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16
  },
  errorText: { color: "#ffd4bd", fontSize: 13, fontWeight: "600", flex: 1 },

  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 12, paddingHorizontal: 4 },
  checkText: { color: "#ffd4bd", fontSize: 12, lineHeight: 18, flex: 1 },

  navRow: { flexDirection: "row", gap: 12, alignItems: "center", marginTop: 20 },
  backBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "#2a1508",
    paddingVertical: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  backBtnText: { color: "#ffd4bd", fontWeight: "800", fontSize: 14 },
  nextBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#4caf50",
    paddingVertical: 14,
    borderRadius: 999
  },
  nextBtnText: { color: "#1a0d06", fontWeight: "900", fontSize: 14 },
  submitBtn: {
    flex: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#4caf50",
    paddingVertical: 14,
    borderRadius: 999
  },
  submitBtnText: { color: "#1a0d06", fontWeight: "900", fontSize: 14 },

  successOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "center", alignItems: "center", padding: 24 },
  successCard: {
    backgroundColor: "#2a1508",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#3a1e0a",
    padding: 24,
    alignItems: "center",
    maxWidth: 420,
    width: "100%"
  },
  successBadgeCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#4caf5022",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14
  },
  successTitle: { color: "#ffd4bd", fontSize: 20, fontWeight: "900", textAlign: "center", marginBottom: 8 },
  trackingPill: {
    backgroundColor: "#160b05",
    color: "#4caf50",
    fontSize: 12,
    fontWeight: "900",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#4caf5055",
    marginBottom: 14
  },
  successDesc: { color: "#ffd4bd", fontSize: 13, lineHeight: 20, textAlign: "center", marginBottom: 20 },
  doneBtn: { backgroundColor: "#4caf50", paddingVertical: 14, paddingHorizontal: 28, borderRadius: 999, width: "100%", alignItems: "center" },
  doneBtnText: { color: "#1a0d06", fontWeight: "900", fontSize: 14 }
});
