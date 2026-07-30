import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { HomeScreen } from "./src/HomeScreen";
import { CameraScreen } from "./src/CameraScreen";
import { AudioPermissionSheet } from "./src/AudioPermissionSheet";
import { AudioRecordingScreen } from "./src/AudioRecordingScreen";
import { useCameraPermission, useLocationPermission } from "./src/permissions";

export type Screen = "home" | "camera" | "audioPermission" | "audioRecording";

export default function App() {
  // using state instead of react navigation for simplicity
  const [screen, setScreen] = useState<Screen>("home");
  const location = useLocationPermission();
  const camera = useCameraPermission();

  // Matches comapeo, which asks for camera + location together at launch,
  // before onboarding. iOS queues permission dialogs and shows them one at a
  // time, so these must be awaited in sequence — firing both at once can drop
  // the second prompt.
  useEffect(() => {
    (async () => {
      await location.request();
      await camera.request();
    })();
  }, []);

  return (
    <View style={styles.container}>
      {screen === "home" ? (
        <HomeScreen
          location={location}
          camera={camera}
          onNavigate={setScreen}
        />
      ) : screen === "camera" ? (
        <CameraScreen camera={camera} onBack={() => setScreen("home")} />
      ) : screen === "audioPermission" ? (
        <AudioPermissionSheet
          onNotNow={() => setScreen("home")}
          onGranted={() => setScreen("audioRecording")}
        />
      ) : (
        <AudioRecordingScreen onBack={() => setScreen("home")} />
      )}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
});
