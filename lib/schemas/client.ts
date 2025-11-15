import { z } from "zod";

const clientDisplayNameSchema = z
  .string({
    required_error: "Client name is required.",
    invalid_type_error: "Client name must be a string.",
  })
  .trim()
  .min(2, "Client name must be at least 2 characters long.")
  .max(50, "Client name must be under 50 characters.");

const clientIdSchema = z
  .string({
    required_error: "Client id is required.",
    invalid_type_error: "Client id must be a string.",
  })
  .uuid("Client id must be a valid UUID.");

const clientDisplayNameInputSchema = z.preprocess(
  (value) => {
    if (typeof value !== "string") {
      return value;
    }

    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  },
  clientDisplayNameSchema.optional(),
);

const clientEmailSchema = z
  .string({
    required_error: "Email is required.",
    invalid_type_error: "Email must be a string.",
  })
  .email("Enter a valid email address.")
  .transform((value) => value.toLowerCase());

const clientPasswordSchema = z
  .string({
    required_error: "Password is required.",
    invalid_type_error: "Password must be a string.",
  })
  .min(8, "Password must be at least 8 characters long.")
  .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/, "Use at least one letter and one number.");

export const createClientSchema = z.object({
  displayName: clientDisplayNameInputSchema,
  email: clientEmailSchema,
  password: clientPasswordSchema,
});

export const updateClientSchema = z
  .object({
    id: clientIdSchema,
    displayName: clientDisplayNameInputSchema,
    email: clientEmailSchema.optional(),
  })
  .refine(
    (value) => value.displayName !== undefined || value.email !== undefined,
    {
      message: "Provide at least one field to update.",
      path: ["displayName"],
    },
  );

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
export type ClientIdInput = z.infer<typeof clientIdSchema>;

export const deleteClientSchema = z.object({
  id: clientIdSchema,
});

export type DeleteClientInput = z.infer<typeof deleteClientSchema>;


