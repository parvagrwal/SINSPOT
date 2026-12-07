/**
 * Pure Devvit Journeys telemetry port consumed by server routes and adapters.
 * Zero `@devvit/*` imports belong here or anywhere in `src/server/core/`.
 */

export type JourneyReceiptStatus =
  | 'JOURNEY_RECEIPT_UNSPECIFIED'
  | 'JOURNEY_RECEIPT_VALID'
  | 'JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED'
  | 'JOURNEY_RECEIPT_DENIED_RATE_LIMITED'
  | 'JOURNEY_RECEIPT_DENIED_DUPLICATE'
  | 'JOURNEY_RECEIPT_INVALID'
  | 'JOURNEY_RECEIPT_DENIED_DISABLED'
  | 'JOURNEY_RECEIPT_DENIED_PLAYTEST';

export interface JourneyReceipt {
  readonly status: JourneyReceiptStatus;
  readonly message: string;
}

export interface TelemetryStartResult {
  readonly journeyId: string;
  readonly receipt: JourneyReceipt;
}

export interface TelemetryEventResult {
  readonly receipt: JourneyReceipt;
  readonly shouldNotifyClient?: boolean | undefined;
}

export interface TelemetryProgressInput {
  readonly journeyId: string;
  readonly progress: number;
  readonly action?: string | undefined;
  readonly actionDetails?: string | undefined;
}

export interface TelemetryInteractionInput {
  readonly journeyId?: string | undefined;
  readonly action: string;
  readonly actionDetails?: string | undefined;
}

export interface TelemetryGameResult {
  readonly win: boolean;
  readonly score: number;
}

export interface TelemetryEndInput {
  readonly journeyId: string;
  readonly complete: boolean;
  readonly game?: TelemetryGameResult | undefined;
}

export interface TelemetryPort {
  appReady(): Promise<TelemetryEventResult>;
  startJourney(): Promise<TelemetryStartResult>;
  journeyProgress(input: TelemetryProgressInput): Promise<TelemetryEventResult>;
  journeyInteraction(input: TelemetryInteractionInput): Promise<TelemetryEventResult>;
  endJourney(input: TelemetryEndInput): Promise<TelemetryEventResult>;
}

const DISABLED_RECEIPT: JourneyReceipt = {
  status: 'JOURNEY_RECEIPT_UNSPECIFIED',
  message: 'Telemetry adapter not configured.',
};

export const NOOP_TELEMETRY_PORT: TelemetryPort = {
  async appReady() {
    return { receipt: DISABLED_RECEIPT };
  },
  async startJourney() {
    return { journeyId: '', receipt: DISABLED_RECEIPT };
  },
  async journeyProgress() {
    return { receipt: DISABLED_RECEIPT, shouldNotifyClient: false };
  },
  async journeyInteraction() {
    return { receipt: DISABLED_RECEIPT };
  },
  async endJourney() {
    return { receipt: DISABLED_RECEIPT, shouldNotifyClient: false };
  },
};
