import React, { useEffect } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";
import { Button } from "./Button";

export interface ModalShellProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
}

export function ModalShell({
  visible,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 600,
}: ModalShellProps) {
  const { palette } = useTheme();

  useEffect(() => {
    if (!visible || Platform.OS !== "web" || typeof window === "undefined") {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [visible, onClose]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityLabel="Close dialog"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.card,
            {
              maxWidth,
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: palette.border }]}>
            <View style={styles.headerText}>
              <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[TYPOGRAPHY.bodySecondary, styles.subtitle, { color: palette.textSecondary }]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <Button
              label="Close"
              variant="ghost"
              size="sm"
              onPress={onClose}
              testID="modal-close-btn"
            />
          </View>
          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(19, 22, 26, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.lg,
  },
  card: {
    width: "100%",
    maxHeight: "90%",
    borderRadius: RADII.card,
    borderWidth: 1,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg + 2,
    paddingVertical: SPACING.md + 2,
    borderBottomWidth: 1,
  },
  headerText: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
  bodyScroll: {
    maxHeight: "100%",
  },
  bodyContent: {
    padding: SPACING.lg + 2,
    gap: SPACING.md,
  },
});
