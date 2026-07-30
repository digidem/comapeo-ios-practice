import { Pressable, StyleSheet, Text, View } from "react-native";

export function AudioRecordingScreen({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Microphone granted</Text>
      <Text style={styles.body}>
        This is a pretend Audio recording screen or button.
      </Text>
      <Pressable style={styles.button} onPress={onBack}>
        <Text style={styles.buttonText}>Back</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 16,
  },
  title: { fontSize: 22, fontWeight: "600" },
  body: {
    fontSize: 16,
    color: "#555",
    textAlign: "center",
    lineHeight: 23,
  },
  button: {
    marginTop: 16,
    padding: 16,
    paddingHorizontal: 32,
    borderRadius: 8,
    backgroundColor: "#3D4B8C",
  },
  buttonText: { color: "#fff", fontSize: 17, fontWeight: "500" },
});
