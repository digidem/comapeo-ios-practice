import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  openSettings,
  useMicrophonePermission,
  useRecheckOnForeground,
} from "./permissions";

type Props = {
  onNotNow: () => void;
  onGranted: () => void;
};

/**
 * Mirrors AudioAskPermissionBottomSheet in comapeo-mobile
 * Once denied, iOS never prompts again and the button
 * becomes "Go to Settings".
 */
export function AudioPermissionSheet({ onNotNow, onGranted }: Props) {
  const microphone = useMicrophonePermission();

  useRecheckOnForeground(microphone.check);

  useEffect(() => {
    if (microphone.granted) onGranted();
  }, [microphone.granted]);

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Recording audio</Text>
        <Text style={styles.body}>
          To record audio this app needs access to your microphone.
          {microphone.canAskAgain
            ? ""
            : " Microphone access is currently blocked, so it has to be enabled in Settings."}
        </Text>
      </View>

      <View style={styles.actions}>
        <Pressable style={styles.secondary} onPress={onNotNow}>
          <Text style={styles.secondaryText}>Not Now</Text>
        </Pressable>

        {microphone.canAskAgain ? (
          <Pressable
            style={styles.primary}
            onPress={() => microphone.request()}
          >
            <Text style={styles.primaryText}>Allow</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.primary} onPress={openSettings}>
            <Text style={styles.primaryText}>Go to Settings</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 32,
    paddingTop: 120,
    justifyContent: "space-between",
  },
  content: { gap: 16, alignItems: "center" },
  title: { fontSize: 22, fontWeight: "600", textAlign: "center" },
  body: {
    fontSize: 16,
    color: "#555",
    textAlign: "center",
    lineHeight: 23,
  },
  actions: { gap: 12, paddingBottom: 40 },
  primary: {
    padding: 16,
    borderRadius: 8,
    backgroundColor: "#3D4B8C",
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontSize: 17, fontWeight: "500" },
  secondary: {
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ccc",
    alignItems: "center",
  },
  secondaryText: { fontSize: 17, color: "#333" },
});
