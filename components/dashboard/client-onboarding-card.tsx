"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { createClientSchema, type CreateClientInput } from "@/lib/schemas/client";

type CreateClientFormValues = CreateClientInput;

export function ClientOnboardingCard() {
  const router = useRouter();
  const [signupUrl] = useState<string>(() => {
    if (typeof window === "undefined") {
      return "";
    }
    const url = new URL("/signup", window.location.origin);
    url.searchParams.set("role", "client");
    return url.toString();
  });
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!copyFeedback) {
      return;
    }

    const timeout = window.setTimeout(() => setCopyFeedback(null), 2500);
    return () => window.clearTimeout(timeout);
  }, [copyFeedback]);

  const form = useForm<CreateClientFormValues>({
    resolver: zodResolver(createClientSchema),
    defaultValues: {
      displayName: "",
      email: "",
      password: "",
    },
  });

  const isSubmitting = form.formState.isSubmitting;

  const onCopyLink = useCallback(async () => {
    if (!signupUrl) {
      return;
    }

    try {
      await navigator.clipboard.writeText(signupUrl);
      setCopyFeedback("Link copied to clipboard.");
    } catch {
      setCopyFeedback("Copy failed. Highlight the link and copy it manually.");
    }
  }, [signupUrl]);

  const onSubmit = useCallback(
    async (values: CreateClientFormValues) => {
      setSubmitError(null);
      setSubmitSuccess(null);

      const response = await fetch("/api/clients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(values),
      });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        const errorMessage =
          typeof payload === "object" && payload !== null && "error" in payload
            ? String((payload as { error?: unknown }).error ?? "Something went wrong.")
            : "Something went wrong.";
        setSubmitError(errorMessage);
        return;
      }

      const clientEmail = values.email;
      const clientPassword = values.password;

      form.reset();
      router.refresh();

      setSubmitSuccess(
        `Client account created. Share the email (${clientEmail}) and password (${clientPassword}) with your client so they can sign in.`,
      );
    },
    [form, router],
  );

  const submitDisabled = useMemo(() => isSubmitting, [isSubmitting]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base sm:text-lg">Client onboarding</CardTitle>
        <CardDescription>
          Share the client sign-up link or create login credentials yourself.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-2 rounded-lg border border-border/70 bg-muted/10 p-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Sign-up link</p>
            <p className="text-xs text-muted-foreground">
              Send this link to let clients create their own account. The form is pre-filled to
              register them as clients.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              readOnly
              value={signupUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              onClick={onCopyLink}
              disabled={!signupUrl}
            >
              Copy link
            </Button>
          </div>
          {copyFeedback ? (
            <p className="text-xs text-muted-foreground">{copyFeedback}</p>
          ) : null}
        </section>

        <section className="space-y-3 rounded-lg border border-border/70 bg-muted/10 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">Create a client account</p>
              <p className="text-xs text-muted-foreground">
                Use this when you want to hand over credentials directly. Keep the password safe and
                share it securely.
              </p>
            </div>
            <Button
              type="button"
              variant={formVisible ? "ghost" : "default"}
              onClick={() => {
                setFormVisible((value) => !value);
                if (submitError || submitSuccess) {
                  setSubmitError(null);
                  setSubmitSuccess(null);
                }
              }}
            >
              {formVisible ? "Hide form" : "Add a client"}
            </Button>
          </div>

          {formVisible ? (
            <Form {...form}>
              <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
                <FormField
                  control={form.control}
                  name="displayName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Client name</FormLabel>
                      <FormControl>
                        <Input placeholder="Jane Doe" autoComplete="name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input
                          inputMode="email"
                          autoComplete="email"
                          placeholder="client@example.com"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Password</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          autoComplete="new-password"
                          placeholder="Use at least 8 characters, with numbers."
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {submitError ? (
                  <p className="text-sm font-medium text-destructive">{submitError}</p>
                ) : null}
                {submitSuccess ? (
                  <p className="text-sm font-medium text-primary">{submitSuccess}</p>
                ) : null}

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-muted-foreground">
                    After you add the client, share their email and password with them securely.
                  </p>
                  <Button type="submit" disabled={submitDisabled}>
                    {isSubmitting ? "Saving..." : "Create client"}
                  </Button>
                </div>
              </form>
            </Form>
          ) : null}
        </section>
      </CardContent>
    </Card>
  );
}


