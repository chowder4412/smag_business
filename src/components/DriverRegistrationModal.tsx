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
  NIGERIAN_BANKS,
  NIGERIAN_STATES,
  VEHICLE_TYPES,
  validateNIN,
  validateNUBAN,
  validateNigerianPhone
} from "@/lib/nigerianStandards";
import {
  DocumentUploadCard,
  OptionPicker,
  StepBar
} from "./RegistrationComponents";

const STEPS = ["Identity", "Vehicle", "Banking", "Documents"];
const APPLICATION_COOLDOWN_MS = 60_000;
let lastDriverSubmitAt = 0;

export function DriverRegistrationModal({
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
    // Step 1: Personal & KYC
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    phone: "",
    nin: "",
    residentialAddress: "",
    stateOfResidence: "Lagos",
    emergencyContactName: "",
    emergencyContactPhone: "",

    // Step 2: Vehicle & FRSC
    vehicleType: VEHICLE_TYPES[0],
    vehicleMakeModel: "",
    vehiclePlate: "",
    driverLicenseNumber: "",
    lasdriCardNumber: "",

    // Step 3: Banking
    bankName: "Guaranty Trust Bank (GTBank)",
    accountNumber: "",
    accountName: ""
  });

  // Document URIs & File Names
  const [docs, setDocs] = useState<{
    driverLicense: { uri: string | null; name: string | null };
    ninSlip: { uri: string | null; name: string | null };
    vehicleReg: { uri: string | null; name: string | null };
    passportPhoto: { uri: string | null; name: string | null };
  }>({
    driverLicense: { uri: null, name: null },
    ninSlip: { uri: null, name: null },
    vehicleReg: { uri: null, name: null },
    passportPhoto: { uri: null, name: null }
  });

  const [termsAccepted, setTermsAccepted] = useState(false);

  const isBicycle = form.vehicleType.toLowerCase().includes("bicycle");
  const isMotorcycle = form.vehicleType.toLowerCase().includes("motorcycle");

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
      if (!form.name.trim() || form.name.trim().length < 3) {
        setError("Enter your full legal name as it appears on your National ID.");
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        setError("Enter a valid official email address.");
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
        setError("Enter a valid Nigerian phone number (e.g. 08012345678 or +2348012345678).");
        return false;
      }
      if (!validateNIN(form.nin)) {
        setError("National Identification Number (NIN) must be strictly 11 digits.");
        return false;
      }
      if (!form.residentialAddress.trim()) {
        setError("Residential address is required for KYC compliance.");
        return false;
      }
      if (!form.emergencyContactName.trim() || !form.emergencyContactPhone.trim()) {
        setError("Next of kin / emergency contact name and phone are required.");
        return false;
      }
      return true;
    }

    if (s === 2) {
      if (!form.vehicleMakeModel.trim()) {
        setError(isBicycle ? "Enter bicycle make/brand (e.g. Phoenix, Giant, Trek)." : "Enter vehicle make and model (e.g. Bajaj Boxer BM100).");
        return false;
      }
      if (!isBicycle && !form.vehiclePlate.trim()) {
        setError(isMotorcycle ? "Motorcycle plate number is required (e.g. LAGOS KJA-829-QD)." : "Vehicle plate number is required (e.g. KJA-829-XY).");
        return false;
      }
      if (!isBicycle && (!form.driverLicenseNumber.trim() || form.driverLicenseNumber.trim().length < 6)) {
        setError(isMotorcycle ? "Enter a valid FRSC Rider's Card / Class A license number." : "Enter a valid FRSC driver's license number.");
        return false;
      }
      return true;
    }

    if (s === 3) {
      if (!form.bankName) {
        setError("Select your settlement bank.");
        return false;
      }
      if (!validateNUBAN(form.accountNumber)) {
        setError("Bank account number must be strictly 10 digits (CBN NUBAN format).");
        return false;
      }
      if (!form.accountName.trim() || form.accountName.trim().length < 3) {
        setError("Account name is required and should match your legal name.");
        return false;
      }
      return true;
    }

    if (s === 4) {
      if (!termsAccepted) {
        setError("You must certify compliance with Federal Republic of Nigeria Road Regulations.");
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
    if (now - lastDriverSubmitAt < APPLICATION_COOLDOWN_MS) {
      const secs = Math.ceil((APPLICATION_COOLDOWN_MS - (now - lastDriverSubmitAt)) / 1000);
      setError(`Please wait ${secs}s before submitting another application.`);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Create account in Firebase Auth
      const user = await businessSignUp(form.email.trim(), form.password);

      // 2. Upload KYC documents to Firebase Storage (with graceful offline fallback)
      const uploadDocSafe = async (uri: string | null, docType: string) => {
        if (!uri) return "";
        try {
          const path = `kyc_documents/${user.uid}/driver_${docType}_${Date.now()}.jpg`;
          return await uploadKycFile(uri, path);
        } catch (e) {
          console.warn(`Doc upload fallback for ${docType}:`, e);
          return "attached_local_file";
        }
      };

      const [driverLicenseUrl, ninSlipUrl, vehicleRegUrl, passportPhotoUrl] = await Promise.all([
        uploadDocSafe(docs.driverLicense.uri, "license"),
        uploadDocSafe(docs.ninSlip.uri, "nin"),
        uploadDocSafe(docs.vehicleReg.uri, "vehiclereg"),
        uploadDocSafe(docs.passportPhoto.uri, "portrait")
      ]);

      // 3. Save official regulatory application in Firestore
      const effectivePlate = isBicycle ? (form.vehiclePlate.trim() || "BICYCLE-COURIER") : form.vehiclePlate.trim().toUpperCase().slice(0, 20);
      const effectiveLicense = isBicycle ? "N/A - Bicycle Courier" : form.driverLicenseNumber.trim().toUpperCase().slice(0, 40);

      await setDoc(doc(db, "driver_applications", user.uid), {
        uid: user.uid,
        name: form.name.trim().slice(0, 100),
        email: form.email.trim().toLowerCase().slice(0, 120),
        phone: form.phone.trim().slice(0, 25),
        nin: form.nin.trim(),
        residentialAddress: form.residentialAddress.trim().slice(0, 200),
        stateOfResidence: form.stateOfResidence,
        emergencyContactName: form.emergencyContactName.trim().slice(0, 100),
        emergencyContactPhone: form.emergencyContactPhone.trim().slice(0, 25),
        vehicleType: form.vehicleType,
        vehicleMakeModel: form.vehicleMakeModel.trim().slice(0, 60),
        vehiclePlate: effectivePlate,
        licenseNumber: effectiveLicense,
        driverLicenseNumber: effectiveLicense,
        lasdriCardNumber: isBicycle ? "" : form.lasdriCardNumber.trim().toUpperCase().slice(0, 40),
        bankName: form.bankName,
        accountNumber: form.accountNumber.trim().slice(0, 10),
        accountName: form.accountName.trim().slice(0, 100),
        documents: {
          driverLicenseUrl: driverLicenseUrl || null,
          ninSlipUrl: ninSlipUrl || null,
          vehicleRegUrl: vehicleRegUrl || null,
          passportPhotoUrl: passportPhotoUrl || null
        },
        driverLicenseDocUrl: driverLicenseUrl || null,
        ninSlipDocUrl: ninSlipUrl || null,
        vehicleRegDocUrl: vehicleRegUrl || null,
        passportPhotoDocUrl: passportPhotoUrl || null,
        regulatoryStandard: isBicycle ? "BICYCLE_COURIER_NIMC_V1" : "FRSC_MOT_NIGERIA_V1",
        status: "pending",
        appliedAtIso: new Date().toISOString()
      });

      // 4. Sign out so unapproved user awaits review
      await businessSignOut();
      lastDriverSubmitAt = Date.now();
      setSuccessTrackingId(`SMAG-DRV-${user.uid.slice(0, 6).toUpperCase()}`);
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
                <MaterialIcons name="shield" size={13} color="#f8a91f" />
                <Text style={styles.govBadgeText}>Commercial Rider Portal · Nigeria</Text>
              </View>
              <Text style={styles.modalMainTitle}>Driver & Courier Registration</Text>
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

            {/* STEP 1: IDENTITY */}
            {step === 1 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>Personal Identity & Nigerian KYC</Text>
                <Text style={styles.sectionSub}>All details are verified under NIMC and national courier standards.</Text>

                <InputField label="Full Legal Name (as on NIN)" value={form.name} onChange={set("name")} placeholder="e.g. Ibrahim Emeka Adeleke" icon="person-outline" maxLength={100} />
                <InputField label="Official Email Address" value={form.email} onChange={set("email")} placeholder="ibrahim@example.com" keyboard="email-address" icon="mail-outline" maxLength={120} />
                <InputField label="Password" value={form.password} onChange={set("password")} placeholder="At least 8 characters" secure icon="lock-outline" maxLength={128} />
                <InputField label="Confirm Password" value={form.confirmPassword} onChange={set("confirmPassword")} placeholder="Re-enter password" secure icon="lock-outline" maxLength={128} />
                <InputField label="Phone Number" value={form.phone} onChange={set("phone")} placeholder="08012345678 or +234..." keyboard="phone-pad" icon="phone-android" maxLength={20} />
                <InputField label="National Identification Number (NIN)" value={form.nin} onChange={set("nin")} placeholder="11 digits (e.g. 12345678901)" keyboard="phone-pad" icon="badge" maxLength={11} />
                <InputField label="Residential Address" value={form.residentialAddress} onChange={set("residentialAddress")} placeholder="House No, Street, Landmark" icon="place" maxLength={200} />

                <OptionPicker label="State of Residence" value={form.stateOfResidence} options={NIGERIAN_STATES} icon="map" onSelect={set("stateOfResidence")} />

                <View style={styles.divider} />
                <Text style={styles.subsectionTitle}>Emergency Contact / Next of Kin</Text>
                <InputField label="Contact Full Name" value={form.emergencyContactName} onChange={set("emergencyContactName")} placeholder="e.g. Mary Adeleke (Sister)" icon="people-outline" maxLength={100} />
                <InputField label="Contact Phone Number" value={form.emergencyContactPhone} onChange={set("emergencyContactPhone")} placeholder="+234 802 345 6789" keyboard="phone-pad" icon="phone-forwarded" maxLength={20} />
              </View>
            )}

            {/* STEP 2: VEHICLE & FRSC */}
            {step === 2 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>
                  {isBicycle ? "Bicycle & Courier Equipment Details" : isMotorcycle ? "FRSC Rider's Card & Motorcycle Compliance" : "FRSC & Vehicle Safety Compliance"}
                </Text>
                <Text style={styles.sectionSub}>
                  {isBicycle
                    ? "Bicycle couriers operate non-motorized transport (no driver's license or plate needed)."
                    : isMotorcycle
                    ? "Commercial dispatch motorcycles require an FRSC Class A Rider's Card and plate registration."
                    : "Motorized vehicles require a valid FRSC driver's license and vehicle roadworthiness papers."}
                </Text>

                <OptionPicker label="Vehicle Category" value={form.vehicleType} options={VEHICLE_TYPES} icon="directions-bike" onSelect={set("vehicleType")} />

                <InputField
                  label={isBicycle ? "Bicycle Brand & Model" : isMotorcycle ? "Motorcycle Make & Model" : "Vehicle Make & Model"}
                  value={form.vehicleMakeModel}
                  onChange={set("vehicleMakeModel")}
                  placeholder={isBicycle ? "e.g. Phoenix Road Bike / Giant Mountain Bike" : "e.g. Bajaj Boxer BM100 / TVS HLX 125"}
                  icon={isBicycle ? "pedal-bike" : "two-wheeler"}
                  maxLength={60}
                />

                {!isBicycle ? (
                  <>
                    <InputField
                      label={isMotorcycle ? "Motorcycle Plate Number (State Registered)" : "Vehicle Plate Number (State Registered)"}
                      value={form.vehiclePlate}
                      onChange={set("vehiclePlate")}
                      placeholder={isMotorcycle ? "e.g. LAGOS KJA-829-QD" : "e.g. LAGOS KJA-829-XY"}
                      caps="characters"
                      icon="local-offer"
                      maxLength={20}
                    />
                    <InputField
                      label={isMotorcycle ? "Rider's Card / FRSC Class A License Number" : "FRSC Driver's License Number"}
                      value={form.driverLicenseNumber}
                      onChange={set("driverLicenseNumber")}
                      placeholder={isMotorcycle ? "e.g. AAA-00000-AA-00 (Class A)" : "e.g. AAA-00000-AA-00"}
                      caps="characters"
                      icon="badge"
                      maxLength={40}
                    />
                    <InputField
                      label={isMotorcycle ? "LASDRI Rider Permit / State Dispatch Permit (optional)" : "LASDRI / Commercial Permit (optional)"}
                      value={form.lasdriCardNumber}
                      onChange={set("lasdriCardNumber")}
                      placeholder="e.g. LASDRI-98214"
                      caps="characters"
                      icon="card-membership"
                      maxLength={40}
                    />
                  </>
                ) : (
                  <>
                    <InputField
                      label="Bicycle Frame Serial or Identifier (optional)"
                      value={form.vehiclePlate}
                      onChange={set("vehiclePlate")}
                      placeholder="e.g. SN-883921 or color identifier"
                      caps="characters"
                      icon="local-offer"
                      maxLength={30}
                    />
                    <View style={styles.infoCallout}>
                      <MaterialIcons name="info-outline" size={18} color="#f8a91f" />
                      <Text style={styles.infoCalloutText}>
                        Under Nigerian road regulations, bicycle couriers are non-motorized and do not require an FRSC driver's license or plate registration. Your NIMC NIN and guarantor attestation will serve as your primary verification.
                      </Text>
                    </View>
                  </>
                )}
              </View>
            )}

            {/* STEP 3: BANKING */}
            {step === 3 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>Settlement Bank Account (CBN NUBAN)</Text>
                <Text style={styles.sectionSub}>Delivery earnings and tips are automatically settled into this account.</Text>

                <OptionPicker label="Select Nigerian Bank" value={form.bankName} options={NIGERIAN_BANKS} icon="account-balance" onSelect={set("bankName")} />

                <InputField label="NUBAN Account Number (10 Digits)" value={form.accountNumber} onChange={set("accountNumber")} placeholder="10 digits account number" keyboard="phone-pad" icon="credit-card" maxLength={10} />
                <InputField label="Account Name (Must Match NIN Name)" value={form.accountName} onChange={set("accountName")} placeholder="e.g. Ibrahim Emeka Adeleke" icon="person" maxLength={100} />

                <View style={styles.infoCallout}>
                  <MaterialIcons name="security" size={18} color="#f8a91f" />
                  <Text style={styles.infoCalloutText}>Account name must correspond to your official government identification to prevent payout disbursement delays.</Text>
                </View>
              </View>
            )}

            {/* STEP 4: STATUTORY DOCUMENTS */}
            {step === 4 && (
              <View style={styles.formSection}>
                <Text style={styles.sectionHeader}>Statutory KYC Document Uploads</Text>
                <Text style={styles.sectionSub}>Attach clear photos or scanned copies of required documents.</Text>

                <DocumentUploadCard
                  title={isBicycle ? "Guarantor Government ID or Attestation" : isMotorcycle ? "FRSC Rider's Card / License (Class A)" : "FRSC Driver's License (Class B/C)"}
                  standardBadge={isBicycle ? "Identity Attestation" : "FRSC Mandate"}
                  description={
                    isBicycle
                      ? "Valid Government ID (NIN, Voter's Card, or Driver's License) of your guarantor or community referee."
                      : isMotorcycle
                      ? "Clear photo of physical Rider's Card (Class A for motorcycles) or official FRSC temporary slip."
                      : "Clear photo of physical driver's license card or official FRSC temporary slip."
                  }
                  uri={docs.driverLicense.uri}
                  fileName={docs.driverLicense.name || undefined}
                  onChange={(uri, name) => setDocItem("driverLicense", uri, name)}
                />

                <DocumentUploadCard
                  title="NIN Slip / Government Photo ID"
                  standardBadge="NIMC Verified"
                  description="NIMC National Identification Number slip or voter's / international passport."
                  uri={docs.ninSlip.uri}
                  fileName={docs.ninSlip.name || undefined}
                  onChange={(uri, name) => setDocItem("ninSlip", uri, name)}
                />

                <DocumentUploadCard
                  title={isBicycle ? "Photo of Bicycle with Delivery Bag" : isMotorcycle ? "Motorcycle Roadworthiness & Papers" : "Vehicle Registration / Roadworthiness"}
                  standardBadge={isBicycle ? "Equipment Verification" : "MOT / VIO"}
                  description={
                    isBicycle
                      ? "Clear photo of your delivery bicycle and insulated delivery box, bag, or rack."
                      : isMotorcycle
                      ? "Motorcycle proof of ownership, stage carriage / dispatch permit, or state roadworthiness certificate."
                      : "Vehicle proof of ownership certificate, commercial carriage permit, or inspection certificate."
                  }
                  uri={docs.vehicleReg.uri}
                  fileName={docs.vehicleReg.name || undefined}
                  onChange={(uri, name) => setDocItem("vehicleReg", uri, name)}
                />

                <DocumentUploadCard
                  title="Driver Passport Photograph"
                  standardBadge="Facial Portrait"
                  description="Clear front-facing color passport photograph on plain background for driver ID badge."
                  uri={docs.passportPhoto.uri}
                  fileName={docs.passportPhoto.name || undefined}
                  onChange={(uri, name) => setDocItem("passportPhoto", uri, name)}
                />

                <Pressable style={styles.checkRow} onPress={() => setTermsAccepted(!termsAccepted)}>
                  <MaterialIcons name={termsAccepted ? "check-box" : "check-box-outline-blank"} size={22} color={termsAccepted ? "#f8a91f" : "#805032"} />
                  <Text style={styles.checkText}>
                    I certify that all information and documents provided are true and compliant with Nigerian Traffic Regulations and NDPR Data Privacy standards.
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
                  {loading ? <ActivityIndicator color="#1a0d06" /> : <Text style={styles.submitBtnText}>Submit Driver Application</Text>}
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
                  <MaterialIcons name="verified" size={44} color="#f8a91f" />
                </View>
                <Text style={styles.successTitle}>Application Submitted! 🇳🇬</Text>
                <Text style={styles.trackingPill}>Reference: {successTrackingId}</Text>
                <Text style={styles.successDesc}>
                  Your commercial driver registration has been securely lodged with our compliance team. Once your FRSC license and NIN are validated, you can immediately log in with your email and password to begin receiving delivery dispatches.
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
  maxLength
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
}) {
  const [focused, setFocused] = useState(false);
  const [showPass, setShowPass] = useState(false);

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, focused && styles.fieldLabelFocused]}>{label}</Text>
      <View style={[styles.inputBox, focused && styles.inputBoxFocused]}>
        {icon && <MaterialIcons name={icon} size={19} color={focused ? "#f8a91f" : "#965936"} style={{ marginRight: 10 }} />}
        <TextInput
          style={[styles.inputControl, Platform.OS === "web" && ({ outlineStyle: "none" } as any)]}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#7e4a2b"
          keyboardType={keyboard ?? "default"}
          secureTextEntry={Boolean(secure) && !showPass}
          autoCapitalize={caps ?? (secure || keyboard === "email-address" ? "none" : "words")}
          maxLength={maxLength}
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
    backgroundColor: "#f8a91f15",
    borderColor: "#f8a91f55",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: "flex-start",
    marginBottom: 6
  },
  govBadgeText: { fontSize: 10, fontWeight: "800", color: "#f8a91f", textTransform: "uppercase" },
  modalMainTitle: { color: "#ffd4bd", fontSize: 20, fontWeight: "900" },
  closeBtn: { padding: 4 },

  formSection: { gap: 4 },
  sectionHeader: { color: "#ffd4bd", fontSize: 17, fontWeight: "800", marginBottom: 2 },
  sectionSub: { color: "#805032", fontSize: 12, lineHeight: 18, marginBottom: 14 },
  subsectionTitle: { color: "#ffd4bd", fontSize: 14, fontWeight: "800", marginTop: 10, marginBottom: 10 },
  divider: { height: 1, backgroundColor: "#2a1508", marginVertical: 12 },

  fieldWrap: { marginBottom: 14 },
  fieldLabel: { color: "#965936", fontSize: 11, fontWeight: "800", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 },
  fieldLabelFocused: { color: "#f8a91f" },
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
  inputBoxFocused: { borderColor: "#f8a91f", backgroundColor: "#261309" },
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

  infoCallout: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#2a1508",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#f8a91f44",
    marginTop: 6
  },
  infoCalloutText: { color: "#ffd4bd", fontSize: 12, lineHeight: 18, flex: 1 },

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
    backgroundColor: "#f8a91f",
    paddingVertical: 14,
    borderRadius: 999
  },
  nextBtnText: { color: "#1a0d06", fontWeight: "900", fontSize: 14 },
  submitBtn: {
    flex: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8a91f",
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
    backgroundColor: "#f8a91f22",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14
  },
  successTitle: { color: "#ffd4bd", fontSize: 20, fontWeight: "900", textAlign: "center", marginBottom: 8 },
  trackingPill: {
    backgroundColor: "#160b05",
    color: "#f8a91f",
    fontSize: 12,
    fontWeight: "900",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#f8a91f55",
    marginBottom: 14
  },
  successDesc: { color: "#ffd4bd", fontSize: 13, lineHeight: 20, textAlign: "center", marginBottom: 20 },
  doneBtn: { backgroundColor: "#f8a91f", paddingVertical: 14, paddingHorizontal: 28, borderRadius: 999, width: "100%", alignItems: "center" },
  doneBtnText: { color: "#1a0d06", fontWeight: "900", fontSize: 14 }
});
