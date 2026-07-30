import { useCallback, useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import * as Location from "expo-location";
import { Camera } from "expo-camera";
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";

export type PermissionState = {
  granted: boolean;
  /**
   * False once iOS has recorded a denial — the OS will not show the prompt
   * again, so the only route left is the Settings app.
   */
  canAskAgain: boolean;
  status: string;
};

const UNREQUESTED: PermissionState = {
  granted: false,
  canAskAgain: true,
  status: "undetermined",
};

export function useLocationPermission() {
  const [state, setState] = useState<PermissionState>(UNREQUESTED);

  const check = useCallback(async () => {
    const result = await Location.getForegroundPermissionsAsync();
    setState(result);
    return result;
  }, []);

  const request = useCallback(async () => {
    const result = await Location.requestForegroundPermissionsAsync();
    setState(result);
    return result;
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  return { ...state, check, request };
}

export function useCameraPermission() {
  const [state, setState] = useState<PermissionState>(UNREQUESTED);

  const check = useCallback(async () => {
    const result = await Camera.getCameraPermissionsAsync();
    setState(result);
    return result;
  }, []);

  const request = useCallback(async () => {
    const result = await Camera.requestCameraPermissionsAsync();
    setState(result);
    return result;
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  return { ...state, check, request };
}

export function useMicrophonePermission() {
  const [state, setState] = useState<PermissionState>(UNREQUESTED);

  const check = useCallback(async () => {
    const result = await getRecordingPermissionsAsync();
    setState(result);
    return result;
  }, []);

  const request = useCallback(async () => {
    const result = await requestRecordingPermissionsAsync();
    setState(result);
    return result;
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  return { ...state, check, request };
}

/**
 * Re-checks a permission when the app returns to the foreground. Granting in
 * Settings backgrounds the app, so without this the screen still shows the
 * stale denied state after the user comes back.
 */
export function useRecheckOnForeground(check: () => void) {
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => subscription.remove();
  }, [check]);
}

export function openSettings() {
  return Linking.openSettings();
}
