"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, Pencil, RefreshCw, Trash2, X } from "lucide-react";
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
import { useSupabase, useToast } from "@/components/providers";
import {
  createClientSchema,
  updateClientSchema,
  type CreateClientInput,
} from "@/lib/schemas/client";
import type { ClientRosterItem } from "@/lib/supabase";

type ClientsManagementProps = {
  initialClients: ClientRosterItem[];
};

type CreateClientFormValues = CreateClientInput;

const sortClients = (records: ClientRosterItem[]) =>
  [...records].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

const createInviteToken = () => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return Math.random().toString(36).slice(2);
};

export const ClientsManagement = ({
  initialClients,
}: ClientsManagementProps) => {
  const { supabase } = useSupabase();
  const { toast } = useToast();
  const [origin, setOrigin] = useState<string>("");
  const [inviteToken, setInviteToken] = useState<string>(() => createInviteToken());
  const [clients, setClients] = useState<ClientRosterItem[]>(() =>
    sortClients(initialClients),
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ displayName: string; email: string }>(
    { displayName: "", email: "" },
  );
  const [lastCredentials, setLastCredentials] = useState<{
    email: string;
    password: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel("client-roster")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        (payload) => {
          const newRow = payload.new as
            | (ClientRosterItem & { role?: string })
            | null;
          const oldRow = payload.old as
            | (ClientRosterItem & { role?: string })
            | null;

          if (payload.eventType === "INSERT" && newRow?.role === "client") {
            setClients((prev) =>
              sortClients([
                ...prev.filter((item) => item.id !== newRow.id),
                {
                  id: newRow.id,
                  display_name: newRow.display_name,
                  email: newRow.email,
                  created_at: newRow.created_at,
                },
              ]),
            );
            return;
          }

          if (payload.eventType === "UPDATE") {
            if (newRow?.role !== "client") {
              setClients((prev) => prev.filter((item) => item.id !== oldRow?.id));
              return;
            }

            if (!newRow) {
              return;
            }

            setClients((prev) =>
              sortClients(
                prev.map((item) =>
                  item.id === newRow.id
                    ? {
                        id: newRow.id,
                        display_name: newRow.display_name,
                        email: newRow.email,
                        created_at: newRow.created_at,
                      }
                    : item,
                ),
              ),
            );
            return;
          }

          if (payload.eventType === "DELETE" && oldRow?.role === "client") {
            setClients((prev) => prev.filter((item) => item.id !== oldRow.id));
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  const form = useForm<CreateClientFormValues>({
    resolver: zodResolver(createClientSchema),
    defaultValues: {
      displayName: "",
      email: "",
      password: "",
    },
  });

  const signupLink = useMemo(() => {
    const base = origin || "";
    return `${base}/signup?role=client&token=${inviteToken}`;
  }, [origin, inviteToken]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(signupLink);
      toast({
        variant: "success",
        title: "Link copied",
        description: "Share this with clients so they sign up directly.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Copy failed",
        description: "Highlight the link and copy it manually.",
      });
    }
  }, [signupLink, toast]);

  const regenerateLink = useCallback(() => {
    setInviteToken(createInviteToken());
    toast({
      title: "Invite link updated",
      description: "Copy the new link before sharing it.",
    });
  }, [toast]);

  const fetchClients = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const response = await fetch("/api/clients");
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          payload?.error ??
            "We couldn't refresh the client roster. Please try again.",
        );
      }

      const fetchedClients = Array.isArray(payload?.clients)
        ? (payload.clients as ClientRosterItem[])
        : [];

      setClients(sortClients(fetchedClients));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Refresh failed unexpectedly.";
      toast({
        variant: "destructive",
        title: "Refresh failed",
        description: message,
      });
    } finally {
      setIsRefreshing(false);
    }
  }, [toast]);

  const onSubmit = useCallback(
    async (values: CreateClientFormValues) => {
      const response = await fetch("/api/clients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(values),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const errorMessage =
          payload && typeof payload === "object" && payload.error
            ? String(payload.error)
            : "We couldn't create the client. Try again in a moment.";

        toast({
          variant: "destructive",
          title: "Unable to create client",
          description: errorMessage,
        });
        return;
      }

      const createdClient = payload?.client as ClientRosterItem | undefined;

      if (createdClient) {
        setClients((prev) =>
          sortClients([
            ...prev.filter((item) => item.id !== createdClient.id),
            createdClient,
          ]),
        );
      } else {
        // Fallback: refresh list if payload missing.
        await fetchClients();
      }

      setLastCredentials({
        email: values.email,
        password: values.password,
      });

      toast({
        variant: "success",
        title: "Client added",
        description: "Share the credentials securely or point them to the invite link.",
      });

      form.reset({
        displayName: "",
        email: "",
        password: "",
      });
    },
    [fetchClients, form, toast],
  );

  const startEditing = useCallback((client: ClientRosterItem) => {
    setEditingId(client.id);
    setEditDraft({
      displayName: client.display_name ?? "",
      email: client.email ?? "",
    });
    setLastCredentials(null);
  }, []);

  const cancelEditing = useCallback(() => {
    setEditingId(null);
    setEditDraft({ displayName: "", email: "" });
  }, []);

  const saveEdits = useCallback(async () => {
    if (!editingId) {
      return;
    }

    const existing = clients.find((item) => item.id === editingId);
    if (!existing) {
      toast({
        variant: "destructive",
        title: "Record not found",
        description: "Refresh the table and try again.",
      });
      cancelEditing();
      return;
    }

    const normalizedName = editDraft.displayName.trim();
    const normalizedEmail = editDraft.email.trim().toLowerCase();

    const hasNameChange =
      (existing.display_name ?? "") !== normalizedName;
    const hasEmailChange =
      (existing.email ?? "") !== normalizedEmail;

    if (!hasNameChange && !hasEmailChange) {
      toast({
        title: "No changes detected",
        description: "Update the name or email before saving.",
      });
      return;
    }

    if (normalizedName.length === 0 && hasNameChange) {
      toast({
        variant: "destructive",
        title: "Client name required",
        description: "Enter at least 2 characters for the client name.",
      });
      return;
    }

    const payload = {
      id: editingId,
      ...(hasNameChange ? { displayName: normalizedName } : {}),
      ...(hasEmailChange ? { email: normalizedEmail } : {}),
    };

    const validation = updateClientSchema.safeParse(payload);
    if (!validation.success) {
      toast({
        variant: "destructive",
        title: "Invalid input",
        description: "Double-check the name and email, then try again.",
      });
      return;
    }

    setSavingId(editingId);
    try {
      const response = await fetch("/api/clients", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(validation.data),
      });

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          result?.error ??
            "We couldn't update this client right now. Please try again.",
        );
      }

      const updatedClient = result?.client as ClientRosterItem | undefined;

      if (updatedClient) {
        setClients((prev) =>
          sortClients(
            prev.map((item) =>
              item.id === updatedClient.id ? updatedClient : item,
            ),
          ),
        );
      } else {
        await fetchClients();
      }

      toast({
        variant: "success",
        title: "Client updated",
        description: "Changes have been saved.",
      });
      cancelEditing();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unexpected update error.";
      toast({
        variant: "destructive",
        title: "Unable to update client",
        description: message,
      });
    } finally {
      setSavingId(null);
    }
  }, [
    cancelEditing,
    clients,
    editDraft.displayName,
    editDraft.email,
    editingId,
    fetchClients,
    toast,
  ]);

  const deleteClient = useCallback(
    async (clientId: string) => {
      const confirmation = window.confirm(
        "Delete this client? This removes their account and access to agents.",
      );

      if (!confirmation) {
        return;
      }

      setDeletingId(clientId);
      try {
        const response = await fetch("/api/clients", {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ id: clientId }),
        });

        if (!response.ok && response.status !== 204) {
          const payload = await response.json().catch(() => null);
          throw new Error(
            payload?.error ??
              "We couldn't delete the client. Please try again shortly.",
          );
        }

        setClients((prev) => prev.filter((item) => item.id !== clientId));
        toast({
          variant: "success",
          title: "Client deleted",
          description: "The client no longer has access to the dashboard.",
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unexpected delete error.";
        toast({
          variant: "destructive",
          title: "Unable to delete client",
          description: message,
        });
      } finally {
        setDeletingId(null);
      }
    },
    [toast],
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">Invite clients</CardTitle>
          <CardDescription>
            Share a pre-filled link or create credentials manually. Supabase stores passwords securely for you.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <section className="space-y-3 rounded-lg border border-border/70 bg-muted/10 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-foreground">Sign-up link</p>
                <p className="text-xs text-muted-foreground">
                  Send this to new clients. The role is preset to `client` so they land on the right dashboard.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={regenerateLink}
                >
                  <RefreshCw className="mr-2 size-4" />
                  Regenerate
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopyLink}
                >
                  <Copy className="mr-2 size-4" />
                  Copy
                </Button>
              </div>
            </div>
            <Input
              readOnly
              value={signupLink}
              onFocus={(event) => event.currentTarget.select()}
              className="font-mono text-xs"
            />
            <p className="text-xs text-muted-foreground">
              Tip: Drop this link into your onboarding email or automation. Regenerate it whenever you need a fresh token.
            </p>
          </section>

          <section className="space-y-3 rounded-lg border border-border/70 bg-muted/10 p-4">
            <div>
              <p className="text-sm font-semibold text-foreground">Create a client account</p>
              <p className="text-xs text-muted-foreground">
                Use this if you want to provide credentials directly. Share the password securely; Supabase hashes it automatically.
              </p>
            </div>
            <Form {...form}>
              <form
                className="space-y-4"
                onSubmit={form.handleSubmit(onSubmit)}
                noValidate
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="displayName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Name
                          <span className="ml-1 text-xs font-normal text-muted-foreground">
                            (optional)
                          </span>
                        </FormLabel>
                        <FormControl>
                          <Input autoComplete="name" placeholder="ACME Corp" {...field} />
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
                </div>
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
                          placeholder="Minimum 8 characters, with numbers."
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-muted-foreground">
                    Reminder: use a secure channel to share the password with your client.
                  </p>
                  <Button type="submit" disabled={form.formState.isSubmitting}>
                    {form.formState.isSubmitting ? "Creating..." : "Create client"}
                  </Button>
                </div>
              </form>
            </Form>
            {lastCredentials ? (
              <div className="rounded-md border border-primary/30 bg-primary/10 p-3 text-xs text-primary-foreground">
                <p className="font-semibold text-primary">Credentials created</p>
                <p>Email: {lastCredentials.email}</p>
                <p>Password: {lastCredentials.password}</p>
                <p className="mt-1 text-muted-foreground">
                  Share these securely. You can regenerate the invite link anytime.
                </p>
              </div>
            ) : null}
          </section>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="text-base sm:text-lg">Client roster</CardTitle>
            <CardDescription>
              Manage all clients tied to your agents. Edits sync in real time across the workspace.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={fetchClients}
            disabled={isRefreshing}
          >
            <RefreshCw className={`mr-2 size-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-4 py-3 font-medium text-muted-foreground">Name</th>
                <th className="px-4 py-3 font-medium text-muted-foreground">Email</th>
                <th className="px-4 py-3 font-medium text-muted-foreground">Created</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {clients.length === 0 ? (
                <tr>
                  <td className="px-4 py-3 text-sm text-muted-foreground" colSpan={4}>
                    No clients yet. Invite them with the link above or create an account manually.
                  </td>
                </tr>
              ) : (
                clients.map((client) => {
                  const isEditing = editingId === client.id;
                  return (
                    <tr key={client.id}>
                      <td className="px-4 py-3 align-top">
                        {isEditing ? (
                          <Input
                            value={editDraft.displayName}
                            onChange={(event) =>
                              setEditDraft((previous) => ({
                                ...previous,
                                displayName: event.currentTarget.value,
                              }))
                            }
                            autoFocus
                          />
                        ) : (
                          <div className="flex flex-col">
                            <span className="font-medium text-foreground">
                              {client.display_name ?? client.email ?? "Unnamed client"}
                            </span>
                            {client.display_name ? (
                              <span className="text-xs text-muted-foreground">
                                {client.email ?? "No email recorded"}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {isEditing ? (
                          <Input
                            value={editDraft.email}
                            onChange={(event) =>
                              setEditDraft((previous) => ({
                                ...previous,
                                email: event.currentTarget.value,
                              }))
                            }
                          />
                        ) : (
                          <span className="text-sm text-muted-foreground">
                            {client.email ?? "No email recorded"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-muted-foreground">
                        {client.created_at
                          ? formatDistanceToNow(new Date(client.created_at), {
                              addSuffix: true,
                            })
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        {isEditing ? (
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={saveEdits}
                              disabled={savingId === client.id}
                            >
                              <Check className="mr-2 size-4" />
                              Save
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={cancelEditing}
                              disabled={savingId === client.id}
                            >
                              <X className="mr-2 size-4" />
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => startEditing(client)}
                              disabled={deletingId === client.id}
                            >
                              <Pencil className="mr-2 size-4" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => deleteClient(client.id)}
                              disabled={deletingId === client.id}
                            >
                              <Trash2 className="mr-2 size-4" />
                              Delete
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
};

