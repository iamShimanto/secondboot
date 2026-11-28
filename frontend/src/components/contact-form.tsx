"use client";

import { useState } from "react";
import { useSubmitContactMutation } from "@/services/api";
import { Alert, Button, Input, Select, Textarea, useToast } from "@/components/ui";

export function ContactForm() {
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("Order question");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submit, state] = useSubmitContactMutation();

  if (sent)
    return (
      <Alert tone="success">
        Thank you — your message was received. We reply to order and support
        messages within one working day.
      </Alert>
    );
  return (
    <form
      style={{ maxWidth: 640 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (message.trim().length < 10) {
          setError("Please describe your question in at least 10 characters.");
          return;
        }
        try {
          await submit({ name, email, phone, subject, message }).unwrap();
          setSent(true);
          toast("Message sent", "success");
        } catch {
          setError("Your message could not be sent. Please try again, or email us directly.");
        }
      }}
      noValidate
    >
      {error ? <Alert tone="error">{error}</Alert> : null}
      <Input label="Your name" required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      <Input label="Email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      <Input label="Phone" optional value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
      <Select
        label="Subject"
        value={subject}
        options={[
          { value: "Order question", label: "Order question" },
          { value: "Product question", label: "Product question" },
          { value: "Return or warranty", label: "Return or warranty" },
          { value: "Payment", label: "Payment" },
          { value: "Other", label: "Other" },
        ]}
        onChange={(e) => setSubject(e.target.value)}
      />
      <Textarea label="Message" required value={message} onChange={(e) => setMessage(e.target.value)} help="Do not include card details or passwords." />
      <p style={{ fontSize: 13, color: "var(--secondary)" }}>
        Messages are rate-limited to prevent abuse. We never ask for your
        password or card details by email.
      </p>
      <Button type="submit" disabled={state.isLoading}>
        {state.isLoading ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}
