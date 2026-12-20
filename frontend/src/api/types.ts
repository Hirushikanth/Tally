// ============================================================
// Shared TypeScript types mirrored from backend DTOs & Prisma
// Sign convention: positive balance = should RECEIVE money
//                  negative balance = OWES money
// Amounts are in minor units (LKR cents: 1 LKR = 100 minor units)
// ============================================================

// --- Auth ---

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export interface RegisterResponse {
  user: AuthUser;
}

export interface SecurityQuestionDto {
  question: string;
  answer: string;
}

export interface RegisterDto {
  name: string;
  email: string;
  password: string;
  securityQuestions: SecurityQuestionDto[];
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface ForgotPasswordDto {
  email: string;
}

export interface SecurityQuestion {
  id: string;
  question: string;
}

export interface ForgotPasswordResponse {
  found: boolean;
  questions: SecurityQuestion[];
}

export interface VerifyAnswersDto {
  email: string;
  answers: { questionId: string; answer: string }[];
}

export interface VerifyAnswersResponse {
  resetToken: string;
}

export interface ResetPasswordDto {
  token: string;
  password: string;
}

export interface ResetPasswordResponse {
  success: boolean;
}

export interface ChangePasswordDto {
  currentPassword: string;
  newPassword: string;
}

export interface UpdateSecurityQuestionsDto {
  currentPassword: string;
  securityQuestions: SecurityQuestionDto[];
}

export interface SuccessResponse {
  success: boolean;
}

// --- Trips ---

export type TripStatus = 'ACTIVE' | 'ARCHIVED';
export type MemberRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
export type BusinessEventType =
  | 'SHARED_EXPENSE'
  | 'LOAN'
  | 'REPAYMENT'
  | 'SETTLEMENT'
  | 'REFUND'
  | 'ADJUSTMENT';

export interface TripUser {
  id: string;
  name: string;
  email: string;
}

export interface TripMember {
  id: string;
  tripId: string;
  userId: string;
  user: TripUser;
  role: MemberRole;
  joinedAt: string;
  leftAt: string | null;
}

export interface Trip {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  status: TripStatus;
  createdAt: string;
  createdById: string;
  members: TripMember[];
  _count?: { businessEvents: number };
}

/** Opt-in list response view. Default/full requests omit the view param. */
export type ListView = 'compact' | 'full';

/** Compact trip-list item (GET /trips?view=compact). */
export interface CompactTrip {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  status: TripStatus;
  createdAt: string;
  createdById: string;
  memberCount: number;
  activityCount: number;
}

export type TripListItem = Trip | CompactTrip;

export interface CreateTripDto {
  name: string;
  description?: string;
  currency?: string;
}

export interface TripSummaryCategory {
  category: string;
  amount: number;
}

export interface TripSummaryResponse {
  tripId: string;
  /** Net shared spending after refunds, in minor units. */
  totalSpent: number;
  /** Net spending per category, largest first. Only positive totals are kept. */
  categories: TripSummaryCategory[];
  /** The newest five full events, ordered `createdAt DESC, id DESC`. */
  recentEvents: BusinessEvent[];
}

// --- Members ---

export interface AddMemberDto {
  email: string;
  role?: MemberRole;
}

// --- Events ---

export type SplitMethod = 'EQUAL' | 'PERCENTAGE' | 'EXACT' | 'CUSTOM' | 'SHARES';

export interface PayerDto {
  memberId: string;
  amountPaid: number;
}

export interface EqualSplitDto {
  method: 'EQUAL';
  participantIds: string[];
}

export interface PercentageSplitDto {
  method: 'PERCENTAGE';
  shares: { memberId: string; percent: number }[];
}

export interface ExactSplitDto {
  method: 'EXACT' | 'CUSTOM';
  shares: { memberId: string; shareOwed: number }[];
}

export interface WeightSplitDto {
  method: 'SHARES';
  shares: { memberId: string; weight: number }[];
}

export type SplitDto = EqualSplitDto | PercentageSplitDto | ExactSplitDto | WeightSplitDto;

export interface CreateSharedExpenseDto {
  amount: number;
  payers: PayerDto[];
  split: SplitDto;
  category?: string;
  notes?: string;
}

export interface CreateLoanDto {
  lenderMemberId: string;
  borrowerMemberId: string;
  amount: number;
  category?: string;
  notes?: string;
}

export interface CreateCashMovementDto {
  cashPayerMemberId: string;
  cashReceiverMemberId: string;
  amount: number;
  type: 'REPAYMENT' | 'SETTLEMENT';
  category?: string;
  notes?: string;
}

export interface CreateRefundDto {
  refundOfId: string;
  refundAmount: number;
  category?: string;
  notes?: string;
}

export interface CreateAdjustmentDto {
  allocations: { memberId: string; amount: number }[];
  category?: string;
  notes?: string;
}

export interface EventAllocation {
  id: string;
  memberId: string;
  amount: number;
  createdAt: string;
  member?: {
    user: TripUser;
  };
}

/**
 * Human-facing "what happened" facts persisted on the event row at creation
 * time (who paid, how it split). Display metadata only — never used to derive
 * balances. Optional because events created before this field existed have none.
 */
export interface EventMetadata {
  payers?: PayerDto[];
  split?: SplitDto;
  lenderMemberId?: string;
  borrowerMemberId?: string;
  cashPayerMemberId?: string;
  cashReceiverMemberId?: string;
  refundedOfId?: string;
  refundedAmount?: number;
  allocations?: { memberId: string; amount: number }[];
}

/** One journal row for a member — the ledger-derived truth behind an event. */
export interface EventPosting {
  id: string;
  businessEventId: string;
  memberId: string;
  amount: number; // signed: positive = should receive, negative = owes
  createdAt: string;
  member?: {
    user: TripUser;
  };
}

export interface BusinessEvent {
  id: string;
  tripId: string;
  type: BusinessEventType;
  notes: string | null;
  category: string | null;
  amount: number;
  createdById: string;
  createdAt: string;
  refundOfId: string | null;
  /** Total already refunded against this event, in minor units (0 when none). */
  refundedTotal?: number;
  refundOf?: { id: string; type: BusinessEventType; amount: number } | null;
  createdBy?: TripUser;
  metadata?: EventMetadata | null;
  postings?: EventPosting[];
  allocations?: EventAllocation[];
}

/**
 * Compact event-list row (GET /trips/:tripId/events?view=compact): row-render
 * fields plus refundedTotal, without full postings, metadata, or allocations.
 * Open details loads the full GET /trips/:tripId/events/:id payload.
 */
export type CompactBusinessEvent = Omit<
  BusinessEvent,
  'metadata' | 'postings' | 'allocations'
>;

// --- Ledger ---

export interface MemberBalanceDto {
  memberId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: MemberRole;
  balance: number; // minor units, signed
}

export interface TripBalancesResponse {
  tripId: string;
  totalSum: number;
  balances: MemberBalanceDto[];
}

export interface MemberLedgerEntry {
  entryId: string;
  amount: number;
  createdAt: string;
  runningBalance: number;
  businessEvent: {
    id: string;
    type: BusinessEventType;
    notes: string | null;
    category: string | null;
    amount: number;
    createdAt: string;
    createdById: string;
    createdBy: TripUser;
    refundOfId: string | null;
  };
}

export interface MemberLedgerResponse extends Paginated<MemberLedgerEntry> {
  memberId: string;
  userName: string;
  currentBalance: number;
}

// --- Settlements ---

export interface SuggestedSettlement {
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amount: number;
}

export interface SettlementSuggestionsResponse {
  tripId: string;
  suggestedSettlements: SuggestedSettlement[];
}

// --- API error ---

export interface ApiError {
  message: string;
  statusCode: number;
}

// --- Pagination ---

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}
