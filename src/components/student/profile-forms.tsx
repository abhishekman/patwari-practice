"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { updateProfileAction } from "@/actions/student";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

function Msg({ m }: { m: { ok: boolean; text: string } | null }) {
  return m ? <p role="status" className={m.ok ? "text-sm text-success" : "text-sm text-destructive"}>{m.text}</p> : null;
}

export function ProfileForms({ name }: { name: string }) {
  const [pending, start] = useTransition();
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <div className="grid max-w-xl gap-6">
      <Card>
        <CardHeader><CardTitle>Your name</CardTitle></CardHeader>
        <CardContent>
          <form
            className="grid gap-3"
            action={(fd) =>
              start(async () => {
                const r = await updateProfileAction(String(fd.get("name") ?? ""));
                setNameMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
              })
            }
          >
            <Label htmlFor="name">Full name</Label>
            <Input id="name" name="name" defaultValue={name} required minLength={2} maxLength={80} />
            <Msg m={nameMsg} />
            <Button type="submit" disabled={pending} className="w-fit">{pending && <Loader2 className="animate-spin" />} Save</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Change password</CardTitle></CardHeader>
        <CardContent>
          <form
            className="grid gap-3"
            action={(fd) =>
              start(async () => {
                const currentPassword = String(fd.get("current") ?? "");
                const newPassword = String(fd.get("next") ?? "");
                if (newPassword.length < 8) return setPwMsg({ ok: false, text: "Use at least 8 characters." });
                const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
                setPwMsg(error ? { ok: false, text: error.message ?? "Could not change password." } : { ok: true, text: "Password changed. Other devices were signed out." });
              })
            }
          >
            <Label htmlFor="current">Current password</Label>
            <Input id="current" name="current" type="password" autoComplete="current-password" required />
            <Label htmlFor="next">New password</Label>
            <Input id="next" name="next" type="password" autoComplete="new-password" required minLength={8} />
            <Msg m={pwMsg} />
            <Button type="submit" disabled={pending} className="w-fit">{pending && <Loader2 className="animate-spin" />} Change password</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
