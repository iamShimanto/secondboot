"use client";

import { useState } from "react";
import { useMutateMutation } from "@/services/api";
import { Button, Input, Select, useToast } from "@/components/ui";

/** Save one AppSetting via PATCH /admin/settings {key, value}. Values are
 * JSON-parsed when they look like JSON (numbers, booleans, objects) so
 * tax_rate_percent / cod_enabled keep their real types. */
const KEYS = [
  "tax_rate_percent",
  "shipping_flat_paisa",
  "store_name",
  "support_email",
  "cod_enabled",
  "maintenance_mode",
] as const;

export default function SettingsForm() {
  const [mutate, mut] = useMutateMutation();
  const toast = useToast();
  const [key, setKey] = useState<string>(KEYS[0]);
  const [value, setValue] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let parsed: unknown = value;
    try {
      parsed = JSON.parse(value);
    } catch {
      // plain string value
    }
    try {
      await mutate({ path: "/admin/settings", method: "PATCH", body: { key, value: parsed } }).unwrap();
      toast(`Setting ${key} saved`, "success");
      setValue("");
    } catch {
      toast("Could not save the setting.", "error");
    }
  }
  return (
    <section style={{ marginTop: 24 }}>
      <h2 style={{ fontSize: 17 }}>Save a setting</h2>
      <form onSubmit={submit} style={{ maxWidth: 560, display: "grid", gap: 4 }}>
        <Select
          label="Setting"
          value={key}
          options={KEYS.map((k) => ({ value: k, label: k }))}
          onChange={(e) => setKey(e.target.value)}
        />
        <Input
          label="Value"
          required
          help="Numbers and true/false are stored as JSON values; anything else is stored as text."
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <div>
          <Button type="submit" disabled={mut.isLoading}>
            {mut.isLoading ? "Saving…" : "Save setting"}
          </Button>
        </div>
      </form>
    </section>
  );
}
