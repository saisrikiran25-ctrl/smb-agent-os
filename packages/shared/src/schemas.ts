import { z } from 'zod';

export const UserRoleSchema = z.enum([
  'Owner',
  'Admin',
  'Manager',
  'Sales member',
  'Support member',
  'Viewer',
]);

export const WorkflowExecutionStatusSchema = z.enum([
  'RECEIVED',
  'AUTHENTICATED',
  'CLASSIFIED',
  'CONTEXT_RETRIEVED',
  'PLAN_CREATED',
  'VALIDATED',
  'AWAITING_APPROVAL',
  'EXECUTING',
  'PARTIALLY_COMPLETED',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
  'ESCALATED',
  'FAILED_RETRYABLE',
  'FAILED_PERMANENT',
  'EXPIRED',
]);

export const ApprovalStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EDITED_APPROVED',
  'ESCALATED',
]);

export const ActorTypeSchema = z.enum(['agent', 'user', 'system']);

export const LeadExtractionResultSchema = z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
  product: z.string().optional(),
  quantity: z.number().optional(),
  delivery_location: z.string().optional(),
  requested_time: z.string().optional(),
  budget: z.string().optional(),
  timeframe: z.string().optional(),
  questions: z.array(z.string()).default([]),
  intent: z
    .enum([
      'purchase_inquiry',
      'travel_inquiry',
      'price_check',
      'support',
      'general_inquiry',
      'refund_request',
      'spam',
    ])
    .default('purchase_inquiry'),
  sentiment: z
    .enum(['positive', 'neutral', 'urgent', 'frustrated'])
    .default('neutral'),
  missing_information: z.array(z.string()).default([]),
  recommended_action: z.string().default('salesperson_followup'),
  confidence: z.number().min(0).max(1).default(1),
  travel: z.lazy(() => TravelLeadDetailsSchema).optional(),
});

// Travel lead details as returned by the model. Every field is optional and
// nullable: the model must leave a field empty rather than guess.
const optionalString = z
  .string()
  .nullish()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));
const optionalPositiveInt = z
  .number()
  .nullish()
  .transform((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined));

export const TravelLeadDetailsSchema = z.object({
  destination: optionalString,
  origin_city: optionalString,
  travel_month: optionalString,
  travel_start_date: optionalString,
  duration_days: optionalPositiveInt,
  adults: optionalPositiveInt,
  children: z
    .number()
    .nullish()
    .transform((v) => (typeof v === 'number' && v >= 0 ? Math.round(v) : undefined)),
  travelers_total: optionalPositiveInt,
  trip_type: z
    .enum(['family', 'honeymoon', 'friends', 'solo', 'corporate', 'group_tour', 'pilgrimage', 'other'])
    .nullish()
    .transform((v) => v ?? undefined),
  budget_inr: optionalPositiveInt,
  budget_basis: z
    .enum(['total', 'per_person'])
    .nullish()
    .transform((v) => v ?? undefined),
  special_requests: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
});

export const TravelExtractionResponseSchema = z.object({
  name: optionalString,
  intent: z
    .enum(['travel_inquiry', 'general_inquiry', 'support', 'refund_request', 'spam'])
    .default('travel_inquiry'),
  sentiment: z.enum(['positive', 'neutral', 'urgent', 'frustrated']).default('neutral'),
  questions: z.array(z.string()).nullish().transform((v) => v ?? []),
  confidence: z.number().min(0).max(1).default(0.8),
  travel: TravelLeadDetailsSchema,
});

export const FollowupDraftResponseSchema = z.object({
  draft_text: z.string().min(1),
  confidence: z.number().min(0).max(1).default(0.8),
});

export const InboundLeadPayloadSchema = z.object({
  tenant_id: z.string().min(1),
  channel: z.enum(['whatsapp', 'web_form', 'mock_api']),
  external_lead_id: z.string().min(1),
  sender_phone: z.string().optional(),
  sender_name: z.string().optional(),
  message_text: z.string().min(1),
  metadata: z.record(z.any()).default({}),
});

export const ApprovalActionRequestSchema = z.object({
  action: z.enum([
    'APPROVE',
    'REJECT',
    'EDIT_AND_APPROVE',
    'REVISE',
    'ASSIGN',
    'ESCALATE',
    'PAUSE',
    'CANCEL',
  ]),
  review_notes: z.string().optional(),
  edited_content: z.record(z.any()).optional(),
  assign_to: z.string().optional(),
});

export const DocumentUploadSchema = z.object({
  title: z.string().min(1),
  category: z.string().default('general'),
  verification_status: z.enum(['verified', 'draft', 'expired']).default('verified'),
  content: z.string().min(1),
  metadata: z.record(z.any()).default({}),
});
