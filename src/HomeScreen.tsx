import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Screen } from "../App";
import {
  useMicrophonePermission,
  useRecheckOnForeground,
  type PermissionState,
} from "./permissions";

type Props = {
  location: PermissionState & { check: () => void };
  camera: PermissionState & { check: () => void };
  onNavigate: (screen: Screen) => void;
};

export function HomeScreen({ location, camera, onNavigate }: Props) {
  const microphone = useMicrophonePermission();

  useRecheckOnForeground(() => {
    location.check();
    camera.check();
    microphone.check();
  });

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Permission check</Text>
      <Text style={styles.subtitle}>
        Location and camera are requested at launch, matching Comapeo.
        Microphone is requested on demand, when you go to record audio.
      </Text>

      <StatusRow
        label="Location"
        granted={location.granted}
        canAskAgain={location.canAskAgain}
      />
      <StatusRow
        label="Camera"
        granted={camera.granted}
        canAskAgain={camera.canAskAgain}
      />
      <StatusRow
        label="Microphone"
        granted={microphone.granted}
        canAskAgain={microphone.canAskAgain}
      />

      <View style={styles.actions}>
        <Button label="Open camera" onPress={() => onNavigate("camera")} />
        <Button
          label="Record audio"
          onPress={() =>
            onNavigate(
              microphone.granted ? "audioRecording" : "audioPermission",
            )
          }
        />
      </View>
    </ScrollView>
  );
}

function StatusRow({
  label,
  granted,
  canAskAgain,
}: {
  label: string;
  granted: boolean;
  canAskAgain: boolean;
}) {
  const status = granted ? "granted" : canAskAgain ? "not asked" : "blocked";

  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        style={[
          styles.rowStatus,
          granted
            ? styles.granted
            : canAskAgain
              ? styles.pending
              : styles.denied,
        ]}
      >
        {status}
      </Text>
    </View>
  );
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingTop: 80, gap: 12 },
  title: { fontSize: 24, fontWeight: "600" },
  subtitle: { fontSize: 15, color: "#555", marginBottom: 12, lineHeight: 21 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderRadius: 8,
    backgroundColor: "#f2f2f5",
  },
  rowLabel: { fontSize: 17 },
  rowStatus: { fontSize: 15 },
  granted: { color: "#2F6B4F" },
  pending: { color: "#888" },
  denied: { color: "#B3261E" },
  actions: { marginTop: 20, gap: 12 },
  button: {
    padding: 16,
    borderRadius: 8,
    backgroundColor: "#3D4B8C",
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontSize: 17, fontWeight: "500" },
});
