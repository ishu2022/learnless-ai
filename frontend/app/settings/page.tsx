"use client";

import { KeyRound, LogOut, Monitor, Moon, Palette, Sun, User as UserIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth-provider";
import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/require-auth";
import { type ThemePreference, useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useChangePassword, useUpdateProfile } from "@/hooks/use-course-learning";

const THEME_OPTIONS: {
  key: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "light", label: "Light", icon: Sun },
  { key: "dark", label: "Dark", icon: Moon },
  { key: "system", label: "System", icon: Monitor },
];

export default function SettingsPage() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const profileMutation = useUpdateProfile();
  const passwordMutation = useChangePassword();

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.full_name) {
      setFullName(user.full_name);
    }
  }, [user?.full_name]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (trimmed.length < 2) {
      showToast("Full name must be at least 2 characters.", "error");
      return;
    }
    try {
      await profileMutation.mutateAsync(trimmed);
      showToast("Profile updated.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update profile.", "error");
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    try {
      await passwordMutation.mutateAsync({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast("Password changed successfully.");
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Could not change password.");
    }
  }

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <RequireAuth>
      <AppShell title="Settings">
        <div className="mx-auto max-w-3xl space-y-6">
          {/* Profile Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserIcon className="h-4 w-4 text-primary" />
                Account Profile
              </CardTitle>
              <CardDescription>
                Manage your display name and review your registered account details.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <FormField id="settings_email" label="Email address">
                  <Input id="settings_email" value={user?.email ?? ""} disabled />
                </FormField>

                <FormField id="settings_name" label="Full name">
                  <Input
                    id="settings_name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    minLength={2}
                    maxLength={100}
                    required
                  />
                </FormField>

                <div className="flex items-center justify-between pt-1">
                  <p className="text-xs text-muted-foreground">
                    Member since{" "}
                    {user?.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}
                  </p>
                  <Button type="submit" size="sm" disabled={profileMutation.isPending}>
                    {profileMutation.isPending ? "Saving…" : "Save Profile"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Theme Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-primary" />
                Appearance
              </CardTitle>
              <CardDescription>
                Choose how LearnLess AI looks across your devices.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-3">
                {THEME_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setTheme(opt.key);
                        showToast(`Theme set to ${opt.label}.`);
                      }}
                      className={`flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-semibold transition-colors ${
                        active
                          ? "border-[#2463A6] bg-[#EAF3FF] text-[#174A83] dark:border-primary dark:bg-accent dark:text-accent-foreground"
                          : "border-border bg-white text-muted-foreground hover:bg-[#F3F8FF] hover:text-foreground dark:bg-card"
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Security Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-primary" />
                Password &amp; Security
              </CardTitle>
              <CardDescription>
                Update your password. Requires your current password for verification.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-4">
                {passwordError && (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  >
                    {passwordError}
                  </div>
                )}

                <FormField id="current_password" label="Current password">
                  <Input
                    id="current_password"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </FormField>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField id="new_password" label="New password">
                    <Input
                      id="new_password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={72}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                    <p className="mt-1 text-xs text-muted-foreground">Minimum 8 characters</p>
                  </FormField>

                  <FormField id="confirm_password" label="Confirm new password">
                    <Input
                      id="confirm_password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={72}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </FormField>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={passwordMutation.isPending}>
                    {passwordMutation.isPending ? "Updating…" : "Change Password"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Session Card */}
          <Card>
            <CardHeader>
              <CardTitle>Session</CardTitle>
              <CardDescription>
                Sign out cleanly on this browser and clear stored session tokens.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="destructive" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
