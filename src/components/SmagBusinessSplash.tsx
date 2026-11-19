import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { auth } from "@/lib/firebase";

const logoBadge = require("../../assets/SMAG_logo_transparent.png");

export interface SmagBusinessSplashProps {
  onFinish?: () => void;
  /**
   * If true, keeps the screen mounted without auto-dismissing (useful for testing & previews)
   */
  disableAutoDismiss?: boolean;
}

export function SmagBusinessSplash({ onFinish, disableAutoDismiss = false }: SmagBusinessSplashProps) {
  const router = useRouter() as { replace: (href: string) => void };
  const [dismissed, setDismissed] = useState(false);
  const dismissingRef = useRef(false);

  // 1. Entrance Pop-In Animation (Scale 0.6 -> 1.0, Opacity 0 -> 1)
  const popAnim = useRef(new Animated.Value(0)).current;

  // 2. Continuous Subtle Flame Pulse (Scale 1.0 -> 1.05 -> 1.0)
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // 3. Bottom Progress Bar (0% -> 100% over 1.8s)
  const progressAnim = useRef(new Animated.Value(0)).current;

  // 4. Screen Exit Animation (Opacity 1 -> 0, Scale 1 -> 1.02)
  const exitAnim = useRef(new Animated.Value(0)).current;

  const useNative = Platform.OS !== "web";

  const triggerDismiss = (immediate = false) => {
    if (dismissingRef.current) return;
    dismissingRef.current = true;

    const finalize = () => {
      setDismissed(true);
      if (onFinish) {
        onFinish();
      } else {
        if (auth.currentUser) {
          router.replace("/(app)/home");
        } else {
          router.replace("/(auth)/login");
        }
      }
    };

    if (immediate || Platform.OS === "web" || process.env.NODE_ENV === "test") {
      finalize();
    } else {
      Animated.timing(exitAnim, {
        toValue: 1,
        duration: 320,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: useNative
      }).start(finalize);
    }
  };

  useEffect(() => {
    // 1. Pop-In Entrance
    Animated.spring(popAnim, {
      toValue: 1,
      friction: 6,
      tension: 40,
      useNativeDriver: useNative
    }).start();

    // 2. Looping Subtle Flame Pulse
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: useNative
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: useNative
        })
      ])
    );
    pulseLoop.start();

    // 3. Progress Bar Fill (1800ms)
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: 1800,
      easing: Easing.bezier(0.4, 0, 0.2, 1),
      useNativeDriver: false
    }).start();

    // 4. Auto-dismiss after 2000ms if not disabled
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (!disableAutoDismiss) {
      timer = setTimeout(() => {
        triggerDismiss();
      }, 2000);
    }

    return () => {
      pulseLoop.stop();
      if (timer) clearTimeout(timer);
    };
  }, [disableAutoDismiss, useNative]);

  const popScale = popAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.7, 1]
  });

  const exitOpacity = exitAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0]
  });

  const exitScale = exitAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.02]
  });

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"]
  });

  return (
    <Animated.View
      testID="smag-business-splash-container"
      pointerEvents={dismissed ? "none" : "auto"}
      style={[
        styles.container,
        {
          opacity: exitOpacity,
          transform: [{ scale: exitScale }]
        }
      ]}
    >
      {/* Full-screen tap-to-skip for instant entry */}
      <Pressable
        testID="smag-business-splash-skip"
        accessibilityRole="button"
        accessibilityLabel="Skip to login"
        style={StyleSheet.absoluteFill}
        onPress={() => triggerDismiss(true)}
      />

      {/* Decorative Ambient Background Elements */}
      <View pointerEvents="none" style={styles.ambientLayer}>
        <View style={styles.glowHaloLarge} />
        <View style={styles.ambientDotTopRight} />
        <View style={styles.ambientDotBottomLeft} />
      </View>

      {/* Centered Animated Brand Badge */}
      <Animated.View
        style={[
          styles.badgeWrapper,
          {
            opacity: popAnim,
            transform: [{ scale: popScale }]
          }
        ]}
      >
        {/* Outer Glow Halo */}
        <View style={styles.glowHalo} />

        {/* Breathing Official Brand Badge Image */}
        <Animated.Image
          source={logoBadge}
          style={[
            styles.brandBadgeImage,
            {
              transform: [{ scale: pulseAnim }]
            }
          ]}
          resizeMode="contain"
          accessibilityLabel="SMAG Business"
        />

        {/* Operations Pill Tag */}
        <View style={styles.pillBadge}>
          <Text style={styles.pillBadgeText}>BUSINESS & LOGISTICS</Text>
        </View>

        {/* Accessible screen-reader & test text */}
        <View style={styles.srOnly}>
          <Text>SMAG Business</Text>
          <Text>Kitchen and Logistics Operations</Text>
        </View>
      </Animated.View>

      {/* Bottom Loading Progress & Editorial Caption */}
      <View style={styles.bottomSection}>
        {/* Minimalist Progress Indicator */}
        <View style={styles.loaderContainer}>
          <Animated.View
            style={[
              styles.loaderBar,
              {
                width: progressWidth
              }
            ]}
          />
        </View>

        {/* Refined Brand Subtitle */}
        <Text style={styles.loadingCaption}>Kitchens • Drivers • Fleet Operations</Text>

        {/* Accessible screen-reader & test hook */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue to app"
          style={styles.accessibleContinue}
          onPress={() => triggerDismiss(true)}
        >
          <Text style={styles.srOnly}>Continue</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a0d06", // Brand deep obsidian/dark brown
    alignItems: "center",
    justifyContent: "center",
    position: "relative"
  },
  ambientLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center"
  },
  glowHaloLarge: {
    position: "absolute",
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: "rgba(255, 121, 65, 0.06)"
  },
  ambientDotTopRight: {
    position: "absolute",
    top: "18%",
    right: "12%",
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255, 121, 65, 0.3)"
  },
  ambientDotBottomLeft: {
    position: "absolute",
    bottom: "22%",
    left: "14%",
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255, 121, 65, 0.25)"
  },
  badgeWrapper: {
    alignItems: "center",
    justifyContent: "center",
    position: "relative"
  },
  glowHalo: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "rgba(255, 121, 65, 0.16)"
  },
  brandBadgeImage: {
    width: 190,
    height: 190,
    shadowColor: "#ff7941",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    elevation: 10
  },
  pillBadge: {
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 121, 65, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(255, 121, 65, 0.35)"
  },
  pillBadgeText: {
    color: "#ff7941",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2
  },
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0,
    overflow: "hidden"
  },
  bottomSection: {
    position: "absolute",
    bottom: 56,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingHorizontal: 24
  },
  loaderContainer: {
    width: 130,
    height: 4,
    backgroundColor: "rgba(255, 121, 65, 0.15)",
    borderRadius: 2,
    overflow: "hidden",
    marginBottom: 14
  },
  loaderBar: {
    height: "100%",
    backgroundColor: "#ff7941",
    borderRadius: 2
  },
  loadingCaption: {
    color: "rgba(255, 237, 229, 0.65)",
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.3,
    textAlign: "center"
  },
  accessibleContinue: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0
  }
});
