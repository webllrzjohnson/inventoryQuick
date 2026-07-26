import { z } from "zod";
import { TRANSACTION_TYPES } from "./transactions";

export const emailSchema = z.string().trim().toLowerCase().email();

export const registerSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72),
});

export const workspaceCreateSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
});

export const buildingSchema = z.object({
  name: z.string().trim().min(1, "Building name is required").max(120),
  address: z.string().trim().max(300).optional().nullable(),
  code: z.string().trim().max(30).optional().nullable(),
  unit_count: z.number().int().min(0).max(100000).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const itemSchema = z.object({
  name: z.string().trim().min(1, "Item name is required").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  barcode: z.string().trim().max(128).optional().nullable(),
  manufacturer: z.string().trim().max(120).optional().nullable(),
  model_number: z.string().trim().max(120).optional().nullable(),
  supplier_item_number: z.string().trim().max(120).optional().nullable(),
  unit_of_measure: z.string().trim().max(30).default("each"),
  unit_cost: z.number().min(0).max(9_999_999).optional().nullable(),
  min_stock: z.number().int().min(0).max(1_000_000).default(0),
  reorder_qty: z.number().int().min(0).max(1_000_000).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  default_location_id: z.string().uuid().optional().nullable(),
  preferred_building_id: z.string().uuid().optional().nullable(),
});

/**
 * A transaction as recorded on-device and pushed to the server.
 * `id` is the client-generated UUID and doubles as the idempotency key.
 */
export const transactionInputSchema = z.object({
  id: z.string().uuid(),
  org_id: z.string().uuid(),
  item_id: z.string().uuid(),
  building_id: z.string().uuid().nullable(),
  location_id: z.string().uuid().nullable(),
  dest_building_id: z.string().uuid().optional().nullable(),
  dest_location_id: z.string().uuid().optional().nullable(),
  type: z.enum(TRANSACTION_TYPES),
  quantity_delta: z
    .number()
    .int()
    .refine((n) => n !== 0, { message: "Quantity cannot be zero" }),
  unit_number: z.string().trim().max(30).optional().nullable(),
  work_order_ref: z.string().trim().max(60).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  occurred_at: z.string().datetime({ offset: true }),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type WorkspaceCreateInput = z.infer<typeof workspaceCreateSchema>;
export type BuildingInput = z.infer<typeof buildingSchema>;
export type ItemInput = z.infer<typeof itemSchema>;
export type TransactionInput = z.infer<typeof transactionInputSchema>;
