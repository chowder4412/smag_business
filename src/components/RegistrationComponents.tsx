import { MaterialIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import * as ImagePicker from "expo-image-picker";

export function StepBar({
  currentStep,
  totalSteps,
  steps
}: {
  currentStep: number;
  totalSteps: number;
  steps: string[];
}) {
  return (
    <View style={styles.stepContainer}>
      <View style={styles.stepProgressRow}>
        {steps.map((title, idx) => {
          const stepNum = idx + 1;
          const isActive = stepNum === currentStep;
          const isDone = stepNum < currentStep;
          return (
            <View key={title} style={styles.stepItemWrap}>
              <View
                style={[
                  styles.stepBadge,
                  isActive && styles.stepBadgeActive,
                  isDone && styles.stepBadgeDone
                ]}
              >
                {isDone ? (
                  <MaterialIcons name="check" size={14} color="#1a0d06" />
                ) : (
                  <Text
                    style={[
                      styles.stepBadgeText,
                      isActive && styles.stepBadgeTextActive
                    ]}
                  >
                    {stepNum}
                  </Text>
                )}
              </View>
              <Text
                style={[
                  styles.stepTitle,
                  isActive && styles.stepTitleActive,
                  isDone && styles.stepTitleDone
                ]}
                numberOfLines={1}
              >
                {title}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={styles.progressBarTrack}>
        <View
          style={[
            styles.progressBarFill,
            { width: `${(currentStep / totalSteps) * 100}%` }
          ]}
        />
      </View>
    </View>
  );
}

export function OptionPicker({
  label,
  value,
  options,
  placeholder,
  icon,
  onSelect
}: {
  label: string;
  value: string;
  options: string[];
  placeholder?: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
  onSelect: (v: string) => void;
}) {
  const [modalVisible, setModalVisible] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = options.filter((o) =>
    o.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, modalVisible && styles.fieldLabelFocused]}>
        {label}
      </Text>
      <Pressable
        style={[
          styles.inputContainer,
          modalVisible && styles.inputContainerFocused
        ]}
        onPress={() => {
          setSearch("");
          setModalVisible(true);
        }}
        accessibilityRole="button"
      >
        {icon && (
          <MaterialIcons
            name={icon}
            size={19}
            color={modalVisible ? "#ff7941" : "#965936"}
            style={styles.inputIcon}
          />
        )}
        <Text style={[styles.selectText, !value && { color: "#7e4a2b" }]}>
          {value || placeholder || "Select option..."}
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
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setModalVisible(false)}
        >
          <View
            style={styles.modalContent}
            onStartShouldSetResponder={() => true}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{label}</Text>
              <Pressable
                onPress={() => setModalVisible(false)}
                hitSlop={8}
                style={{ padding: 4 }}
              >
                <MaterialIcons name="close" size={24} color="#ffd4bd" />
              </Pressable>
            </View>

            {options.length > 8 && (
              <View style={styles.searchWrap}>
                <MaterialIcons name="search" size={18} color="#965936" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search options..."
                  placeholderTextColor="#7e4a2b"
                  value={search}
                  onChangeText={setSearch}
                  autoCapitalize="none"
                />
                {search.length > 0 && (
                  <Pressable onPress={() => setSearch("")} hitSlop={8}>
                    <MaterialIcons name="cancel" size={16} color="#7e4a2b" />
                  </Pressable>
                )}
              </View>
            )}

            <FlatList
              data={filtered}
              keyExtractor={(item) => item}
              contentContainerStyle={styles.modalList}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const isSelected = value === item;
                return (
                  <Pressable
                    style={[
                      styles.modalOption,
                      isSelected && styles.modalOptionActive
                    ]}
                    onPress={() => {
                      onSelect(item);
                      setModalVisible(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        isSelected && styles.modalOptionTextActive
                      ]}
                    >
                      {item}
                    </Text>
                    {isSelected && (
                      <MaterialIcons name="check" size={18} color="#ff7941" />
                    )}
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export function DocumentUploadCard({
  title,
  standardBadge,
  description,
  uri,
  fileName,
  onChange
}: {
  title: string;
  standardBadge: string;
  description: string;
  uri: string | null;
  fileName?: string;
  onChange: (uri: string | null, fileName: string | null) => void;
}) {
  const [loading, setLoading] = useState(false);

  async function handlePick() {
    try {
      setLoading(true);
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          "Permission Required",
          "Please grant media gallery access to attach statutory documents."
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.85
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        const name =
          asset.fileName ||
          `${title.toLowerCase().replace(/[^a-z0-9]/g, "_")}.jpg`;
        onChange(asset.uri, name);
      }
    } catch (err) {
      Alert.alert(
        "Upload Error",
        "Could not load image from device. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleCamera() {
    try {
      setLoading(true);
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          "Camera Permission Required",
          "Please grant camera access to photograph your document."
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.85
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        const name = `${title.toLowerCase().replace(/[^a-z0-9]/g, "_")}_snap.jpg`;
        onChange(asset.uri, name);
      }
    } catch {
      Alert.alert("Camera Error", "Could not take photo. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.docCard}>
      <View style={styles.docHeader}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.docTitle}>{title}</Text>
          <Text style={styles.docDesc}>{description}</Text>
        </View>
        <View style={styles.stdBadge}>
          <MaterialIcons name="verified-user" size={11} color="#ff7941" />
          <Text style={styles.stdBadgeText}>{standardBadge}</Text>
        </View>
      </View>

      {uri ? (
        <View style={styles.docAttachedRow}>
          {uri.startsWith("http") || uri.startsWith("file") || uri.startsWith("data") ? (
            <Image source={{ uri }} style={styles.docPreviewThumb} />
          ) : (
            <View style={styles.docPreviewPlaceholder}>
              <MaterialIcons name="description" size={24} color="#ffd4bd" />
            </View>
          )}
          <View style={{ flex: 1, marginHorizontal: 12 }}>
            <Text style={styles.docAttachedTitle} numberOfLines={1}>
              {fileName || "Document Attached"}
            </Text>
            <View style={styles.docVerifiedTag}>
              <MaterialIcons name="check-circle" size={13} color="#4caf50" />
              <Text style={styles.docVerifiedText}>Attached & Ready</Text>
            </View>
          </View>
          <Pressable
            onPress={() => onChange(null, null)}
            style={styles.docRemoveBtn}
            hitSlop={8}
          >
            <MaterialIcons name="delete-outline" size={20} color="#fb5151" />
          </Pressable>
        </View>
      ) : (
        <View style={styles.docActionRow}>
          <Pressable
            style={[styles.docActionBtn, loading && { opacity: 0.5 }]}
            onPress={handlePick}
            disabled={loading}
          >
            <MaterialIcons name="photo-library" size={16} color="#ffd4bd" />
            <Text style={styles.docActionBtnText}>Choose Photo / File</Text>
          </Pressable>

          {Platform.OS !== "web" && (
            <Pressable
              style={[
                styles.docActionBtn,
                styles.docActionBtnSecondary,
                loading && { opacity: 0.5 }
              ]}
              onPress={handleCamera}
              disabled={loading}
            >
              <MaterialIcons name="photo-camera" size={16} color="#ff7941" />
              <Text
                style={[styles.docActionBtnText, { color: "#ff7941" }]}
              >
                Snap Photo
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stepContainer: {
    marginBottom: 20,
    backgroundColor: "#1f0f07",
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  stepProgressRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12
  },
  stepItemWrap: {
    alignItems: "center",
    flex: 1
  },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#331a0b",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
    borderWidth: 1,
    borderColor: "#4a2810"
  },
  stepBadgeActive: {
    backgroundColor: "#ff7941",
    borderColor: "#ff7941"
  },
  stepBadgeDone: {
    backgroundColor: "#4caf50",
    borderColor: "#4caf50"
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: "900",
    color: "#805032"
  },
  stepBadgeTextActive: {
    color: "#1a0d06"
  },
  stepTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: "#6b3a1f",
    textAlign: "center"
  },
  stepTitleActive: {
    color: "#ff7941",
    fontWeight: "800"
  },
  stepTitleDone: {
    color: "#ffd4bd"
  },
  progressBarTrack: {
    height: 4,
    backgroundColor: "#331a0b",
    borderRadius: 999,
    overflow: "hidden"
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: "#ff7941",
    borderRadius: 999
  },

  fieldWrap: {
    marginBottom: 14
  },
  fieldLabel: {
    color: "#965936",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.5
  },
  fieldLabelFocused: {
    color: "#ff7941"
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#160b05",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#331a0b",
    paddingHorizontal: 14,
    minHeight: 48
  },
  inputContainerFocused: {
    borderColor: "#ff7941",
    backgroundColor: "#1f0f07"
  },
  inputIcon: {
    marginRight: 10
  },
  selectText: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: "500",
    color: "#fff0e6"
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20
  },
  modalContent: {
    backgroundColor: "#2a1508",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#3a1e0a",
    width: "100%",
    maxWidth: 440,
    maxHeight: "80%",
    overflow: "hidden"
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#3a1e0a"
  },
  modalTitle: {
    color: "#ffd4bd",
    fontSize: 16,
    fontWeight: "900"
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#160b05",
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    color: "#fff0e6",
    fontSize: 13
  },
  modalList: {
    padding: 12
  },
  modalOption: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 6,
    backgroundColor: "#1a0d06",
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  modalOptionActive: {
    borderColor: "#ff7941",
    backgroundColor: "#ff794115"
  },
  modalOptionText: {
    color: "#ffd4bd",
    fontSize: 13,
    fontWeight: "600",
    flex: 1
  },
  modalOptionTextActive: {
    color: "#ff7941",
    fontWeight: "800"
  },

  docCard: {
    backgroundColor: "#1f0f07",
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  docHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10
  },
  docTitle: {
    color: "#ffd4bd",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 2
  },
  docDesc: {
    color: "#805032",
    fontSize: 11,
    lineHeight: 16
  },
  stdBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#ff794115",
    borderColor: "#ff794155",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6
  },
  stdBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#ff7941",
    textTransform: "uppercase"
  },
  docAttachedRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#160b05",
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2e6930"
  },
  docPreviewThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: "#2a1508"
  },
  docPreviewPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: "#2a1508",
    alignItems: "center",
    justifyContent: "center"
  },
  docAttachedTitle: {
    color: "#fff0e6",
    fontSize: 13,
    fontWeight: "700"
  },
  docVerifiedTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 3
  },
  docVerifiedText: {
    color: "#4caf50",
    fontSize: 11,
    fontWeight: "700"
  },
  docRemoveBtn: {
    padding: 6
  },
  docActionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4
  },
  docActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#331a0b",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#4a2810"
  },
  docActionBtnSecondary: {
    backgroundColor: "#160b05",
    borderColor: "#ff794166"
  },
  docActionBtnText: {
    color: "#ffd4bd",
    fontSize: 12,
    fontWeight: "800"
  }
});
