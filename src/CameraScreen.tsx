import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView as ExpoCameraView } from "expo-camera";
import {
  openSettings,
  useRecheckOnForeground,
  type PermissionState,
} from "./permissions";

type Props = {
  camera: PermissionState & {
    check: () => void;
    request: () => void;
  };
  onBack: () => void;
};

export function CameraScreen({ camera, onBack }: Props) {
  // Camera is already requested at launch, so this screen only re-asks when the
  // launch prompt was dismissed and iOS will still allow a prompt.
  useEffect(() => {
    if (!camera.granted && camera.canAskAgain) {
      camera.request();
    }
  }, [camera.granted, camera.canAskAgain]);

  useRecheckOnForeground(camera.check);

  return (
    <View style={styles.container}>
      {camera.granted ? (
        <ExpoCameraView style={styles.camera} facing="back" />
      ) : (
        <View style={styles.blocked}>
          <Text style={styles.blockedTitle}>
            {camera.canAskAgain
              ? "Waiting for camera permission"
              : "Camera access is blocked"}
          </Text>
          {!camera.canAskAgain && (
            <>
              <Text style={styles.blockedBody}>
                iOS will not show the prompt again. The only way back is the
                Settings app.
              </Text>
              <Pressable style={styles.button} onPress={openSettings}>
                <Text style={styles.buttonText}>Go to Settings</Text>
              </Pressable>
            </>
          )}
        </View>
      )}

      <Pressable style={styles.back} onPress={onBack}>
        <Text style={styles.backText}>Back</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  camera: { flex: 1 },
  blocked: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 16,
  },
  blockedTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "600",
    textAlign: "center",
  },
  blockedBody: {
    color: "#bbb",
    fontSize: 15,
    textAlign: "center",
    lineHeight: 21,
  },
  button: {
    padding: 16,
    paddingHorizontal: 32,
    borderRadius: 8,
    backgroundColor: "#3D4B8C",
  },
  buttonText: { color: "#fff", fontSize: 17, fontWeight: "500" },
  back: {
    position: "absolute",
    top: 60,
    left: 20,
    padding: 12,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  backText: { color: "#fff", fontSize: 17 },
});
