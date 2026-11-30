import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";
import type { AgentTokenPublic, CreateAgentTokenResponse } from "../../shared/types";
import { useAuth } from "../hooks/useAuth";
import { boxwiseApi, BoxwiseApiError } from "../lib/api";
import { FONT_FAMILIES, RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { ModalShell } from "./ModalShell";
import { WorkshopInput } from "./TextInput";

export interface AgentTokensModalProps {
  visible: boolean;
  onClose: () => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Never used";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AgentTokensModal({ visible, onClose }: AgentTokensModalProps) {
  const { palette } = useTheme();
  const { getIdToken } = useAuth();

  const [tokens, setTokens] = useState<AgentTokenPublic[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<CreateAgentTokenResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadTokens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await getIdToken();
      const res = await boxwiseApi.listAgentTokens(idToken);
      setTokens(res.tokens);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load agent keys.");
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    if (visible) {
      void loadTokens();
    } else {
      // Wipe one-time plaintext secret as soon as modal closes.
      setCreatedSecret(null);
      setCopied(false);
      setError(null);
      setNewName("");
    }
  }, [visible, loadTokens]);

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError("Enter a label for the agent key (for example, JARVIS).");
      return;
    }

    setCreating(true);
    setError(null);
    setCopied(false);
    try {
      const idToken = await getIdToken();
      const created = await boxwiseApi.createAgentToken(idToken, trimmed);
      setCreatedSecret(created);
      setNewName("");
      await loadTokens();
    } catch (err) {
      setError(
        err instanceof BoxwiseApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to create agent key.",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopySecret = async () => {
    if (!createdSecret) return;
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(createdSecret.token);
        setCopied(true);
        return;
      } catch {
        // Fallback below if clipboard permission is unavailable
      }
    }
    setCopied(true);
  };

  const handleRevoke = async (tokenId: string) => {
    setRevokingId(tokenId);
    setError(null);
    try {
      const idToken = await getIdToken();
      await boxwiseApi.revokeAgentToken(idToken, tokenId);
      setTokens((prev) =>
        prev.map((t) =>
          t.tokenId === tokenId ? { ...t, revokedAt: new Date().toISOString() } : t,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke agent key.");
    } finally {
      setRevokingId(null);
    }
  };

  const activeTokens = tokens.filter((t) => t.revokedAt === null);
  const revokedTokens = tokens.filter((t) => t.revokedAt !== null);

  return (
    <ModalShell
      visible={visible}
      title="Agent Keys"
      subtitle="Issue revocable bxw_live_ Bearer tokens for external voice/text agents like JARVIS."
      onClose={onClose}
    >
      {error ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: palette.inset, borderColor: palette.danger },
          ]}
        >
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.danger }]}>{error}</Text>
        </View>
      ) : null}

      {createdSecret ? (
        <View
          testID="agent-token-reveal"
          style={[
            styles.secretCard,
            {
              backgroundColor: palette.density.tier1.fill,
              borderColor: palette.primary,
            },
          ]}
        >
          <View style={styles.secretHeader}>
            <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
              Save your new key: {createdSecret.name}
            </Text>
            <Badge label="Shown once" variant="accent" />
          </View>
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Copy this token now. For security, the full secret is never stored and cannot be viewed again once dismissed.
          </Text>
          <View
            style={[
              styles.secretCodeBox,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text
              selectable
              testID="agent-token-secret"
              style={[styles.secretCode, { color: palette.textPrimary }]}
            >
              {createdSecret.token}
            </Text>
          </View>
          <View style={styles.secretActions}>
            <Button
              label={copied ? "Copied!" : "Copy key"}
              variant="secondary"
              size="sm"
              onPress={handleCopySecret}
              testID="copy-agent-token-btn"
            />
            <Button
              label="Done"
              variant="primary"
              size="sm"
              onPress={() => {
                setCreatedSecret(null);
                setCopied(false);
              }}
              testID="agent-token-done-btn"
            />
          </View>
        </View>
      ) : null}

      <View style={styles.createRow}>
        <View style={styles.createInputWrap}>
          <WorkshopInput
            label="New key name"
            placeholder="e.g. JARVIS"
            value={newName}
            onChangeText={setNewName}
            onSubmitEditing={handleCreate}
            returnKeyType="done"
            testID="agent-key-name-input"
          />
        </View>
        <View style={styles.createBtnWrap}>
          <Button
            label="Create key"
            variant="primary"
            loading={creating}
            onPress={handleCreate}
            testID="create-agent-key-btn"
          />
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: palette.border }]} />

      <View style={styles.listHeader}>
        <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
          Active keys ({activeTokens.length})
        </Text>
        <Button
          label="Refresh"
          variant="ghost"
          size="sm"
          onPress={() => void loadTokens()}
          disabled={loading}
        />
      </View>

      {loading && tokens.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Loading keys…
          </Text>
        </View>
      ) : activeTokens.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            { backgroundColor: palette.inset, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            No active agent keys yet. Create one above to authorize an external agent via /api/v1.
          </Text>
        </View>
      ) : (
        <View style={styles.tokenList}>
          {activeTokens.map((token) => (
            <View
              key={token.tokenId}
              testID={`agent-token-row-${token.tokenId}`}
              style={[
                styles.tokenRow,
                { backgroundColor: palette.canvas, borderColor: palette.border },
              ]}
            >
              <View style={styles.tokenMeta}>
                <View style={styles.tokenTitleRow}>
                  <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
                    {token.name}
                  </Text>
                  <Text style={[styles.prefixText, { color: palette.accent }]}>
                    {token.tokenPrefix}••••
                  </Text>
                </View>
                <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                  Created {formatDate(token.createdAt)} · Last used:{" "}
                  {formatDate(token.lastUsedAt)}
                </Text>
              </View>
              <Button
                label="Revoke"
                variant="danger"
                size="sm"
                loading={revokingId === token.tokenId}
                onPress={() => void handleRevoke(token.tokenId)}
                testID={`revoke-token-${token.tokenId}`}
              />
            </View>
          ))}
        </View>
      )}

      {revokedTokens.length > 0 ? (
        <View style={styles.revokedSection}>
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textMuted }]}>
            Revoked ({revokedTokens.length})
          </Text>
          {revokedTokens.map((token) => (
            <View
              key={token.tokenId}
              testID={`agent-token-revoked-${token.tokenId}`}
              style={[
                styles.tokenRow,
                styles.revokedRow,
                { backgroundColor: palette.inset, borderColor: palette.border },
              ]}
            >
              <View style={styles.tokenMeta}>
                <View style={styles.tokenTitleRow}>
                  <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
                    {token.name}
                  </Text>
                  <Text style={[styles.prefixText, { color: palette.textMuted }]}>
                    {token.tokenPrefix}••••
                  </Text>
                </View>
                <Text style={[TYPOGRAPHY.microCaption, { color: palette.textMuted }]}>
                  Created {formatDate(token.createdAt)} · Revoked {formatDate(token.revokedAt)}
                </Text>
              </View>
              <Badge label="Revoked" variant="danger" />
            </View>
          ))}
        </View>
      ) : null}
    </ModalShell>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: RADII.button,
    padding: SPACING.md,
  },
  secretCard: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md + 2,
    gap: SPACING.sm,
  },
  secretHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  secretCodeBox: {
    borderWidth: 1,
    borderRadius: RADII.input,
    padding: SPACING.md,
  },
  secretCode: {
    fontFamily: Platform.OS === "web" ? "monospace" : FONT_FAMILIES.contentBold,
    fontSize: 13,
    lineHeight: 18,
  },
  secretActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: SPACING.sm,
  },
  createRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  createInputWrap: {
    flex: 1,
    minWidth: 200,
  },
  createBtnWrap: {
    paddingBottom: 1,
  },
  divider: {
    height: 1,
    width: "100%",
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  centered: {
    alignItems: "center",
    paddingVertical: SPACING.lg,
    gap: SPACING.sm,
  },
  emptyBox: {
    borderWidth: 1,
    borderRadius: RADII.button,
    padding: SPACING.md,
  },
  tokenList: {
    gap: SPACING.sm,
  },
  tokenRow: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
    flexWrap: "wrap",
  },
  revokedRow: {
    opacity: 0.78,
  },
  tokenMeta: {
    flex: 1,
    minWidth: 200,
    gap: 3,
  },
  tokenTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  prefixText: {
    fontFamily: Platform.OS === "web" ? "monospace" : FONT_FAMILIES.contentRegular,
    fontSize: 12,
  },
  revokedSection: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});
