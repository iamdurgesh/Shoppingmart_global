import { inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

export interface OptionItem<TValue extends string = string> {
  readonly value: TValue;
  readonly labelKey: string;
}

export const MARKETS = [
  'European Union',
  'United Kingdom',
  'Middle East',
  'North America',
  'Other market',
] as const;

export const CATEGORIES = [
  'Consumer Goods',
  'Food and Staples',
  'Textiles',
  'Custom Sourcing',
] as const;

export type Market = (typeof MARKETS)[number];
export type Category = (typeof CATEGORIES)[number];
export type Volume = 'sample' | 'pallet' | 'container' | 'mixed';

export const MARKET_OPTIONS: readonly OptionItem<Market>[] = [
  { value: 'European Union', labelKey: 'quote.options.markets.europeanUnion' },
  { value: 'United Kingdom', labelKey: 'quote.options.markets.unitedKingdom' },
  { value: 'Middle East', labelKey: 'quote.options.markets.middleEast' },
  { value: 'North America', labelKey: 'quote.options.markets.northAmerica' },
  { value: 'Other market', labelKey: 'quote.options.markets.otherMarket' },
];

export const CATEGORY_OPTIONS: readonly OptionItem<Category>[] = [
  { value: 'Consumer Goods', labelKey: 'quote.options.categories.consumerGoods' },
  { value: 'Food and Staples', labelKey: 'quote.options.categories.foodStaples' },
  { value: 'Textiles', labelKey: 'quote.options.categories.textiles' },
  { value: 'Custom Sourcing', labelKey: 'quote.options.categories.customSourcing' },
];

export const VOLUME_OPTIONS: readonly OptionItem<Volume>[] = [
  { value: 'sample', labelKey: 'quote.options.volumes.sample' },
  { value: 'pallet', labelKey: 'quote.options.volumes.pallet' },
  { value: 'container', labelKey: 'quote.options.volumes.container' },
  { value: 'mixed', labelKey: 'quote.options.volumes.mixed' },
];

const VOLUME_PAYLOAD_LABELS: Record<Volume, string> = {
  sample: 'Samples or trial order',
  pallet: 'Pallet-level order',
  container: 'Container load',
  mixed: 'Mixed product shipment',
};

export interface QuoteEnquiryDraft {
  readonly name: string;
  readonly email: string;
  readonly company: string;
  readonly contactDetails: string;
  readonly market: Market;
  readonly category: Category;
  readonly volume: Volume;
  readonly message: string;
  readonly privacyAccepted: boolean;
}

export interface QuoteDraftSnapshot {
  readonly draft: QuoteEnquiryDraft;
  readonly savedAt: string | null;
}

export interface QuoteRequestPayload {
  readonly requestId: string;
  readonly schemaVersion: 'quote-request.v1';
  readonly submittedAt: string;
  readonly source: 'website-quote-form';
  readonly status: 'queued';
  readonly contact: {
    readonly fullName: string;
    readonly email: string;
    readonly companyName: string | null;
    readonly preferredContact: string | null;
  };
  readonly trade: {
    readonly destinationMarket: Market;
    readonly productCategory: Category;
    readonly shipmentSize: {
      readonly code: Volume;
      readonly label: string;
    };
  };
  readonly enquiry: {
    readonly message: string;
  };
  readonly consent: {
    readonly quotationFollowUpAccepted: boolean;
    readonly purpose: 'quotation-follow-up';
  };
  readonly metadata: {
    readonly locale: string;
  };
}

export interface QuoteSubmissionRecord {
  readonly payload: QuoteRequestPayload;
  readonly savedAt: string;
  readonly source: 'website-quote-form';
  readonly status: 'queued';
}

@Injectable({ providedIn: 'root' })
export class QuoteEnquiryService {
  readonly salesEmail = 'global.sales@shoppingmartglobal.com';
  readonly markets = MARKETS;
  readonly categories = CATEGORIES;
  readonly marketOptions = MARKET_OPTIONS;
  readonly categoryOptions = CATEGORY_OPTIONS;
  readonly volumeOptions = VOLUME_OPTIONS;
  readonly volumes = VOLUME_OPTIONS;

  private readonly draftStorageKey = 'shoppingmart-global.quote-enquiry.draft';
  private readonly translocoService = inject(TranslocoService);

  createDefaultDraft(): QuoteEnquiryDraft {
    return {
      name: '',
      email: '',
      company: '',
      contactDetails: '',
      market: 'European Union',
      category: 'Consumer Goods',
      volume: 'sample',
      message: '',
      privacyAccepted: false,
    };
  }

  loadDraftSnapshot(): QuoteDraftSnapshot {
    const fallback: QuoteDraftSnapshot = {
      draft: this.createDefaultDraft(),
      savedAt: null,
    };

    const snapshot = this.readJson<unknown>(this.draftStorageKey);

    if (!snapshot || !this.isRecord(snapshot)) {
      return fallback;
    }

    return {
      draft: this.sanitizeDraft(snapshot['draft']),
      savedAt: typeof snapshot['savedAt'] === 'string' && Number.isFinite(Date.parse(snapshot['savedAt']))
        ? snapshot['savedAt']
        : null,
    };
  }

  persistDraft(draft: QuoteEnquiryDraft): QuoteDraftSnapshot {
    const snapshot: QuoteDraftSnapshot = {
      draft: this.sanitizeDraft(draft),
      savedAt: new Date().toISOString(),
    };

    this.writeJson(this.draftStorageKey, snapshot);
    return snapshot;
  }

  clearDraft(): void {
    try {
      globalThis.localStorage?.removeItem(this.draftStorageKey);
    } catch {
      // Ignore storage errors and keep the form functional.
    }
  }

  buildQuoteRequestPayload(draft: QuoteEnquiryDraft, submittedAt = new Date().toISOString()): QuoteRequestPayload {
    const sanitized = this.sanitizeDraft(draft);
    const shipmentSizeLabel = this.getShipmentSizeLabel(sanitized.volume);

    return {
      requestId: this.createRequestId(),
      schemaVersion: 'quote-request.v1',
      submittedAt,
      source: 'website-quote-form',
      status: 'queued',
      contact: {
        fullName: sanitized.name,
        email: sanitized.email,
        companyName: this.nullIfEmpty(sanitized.company),
        preferredContact: this.nullIfEmpty(sanitized.contactDetails),
      },
      trade: {
        destinationMarket: sanitized.market,
        productCategory: sanitized.category,
        shipmentSize: {
          code: sanitized.volume,
          label: shipmentSizeLabel,
        },
      },
      enquiry: {
        message: sanitized.message,
      },
      consent: {
        quotationFollowUpAccepted: sanitized.privacyAccepted,
        purpose: 'quotation-follow-up',
      },
      metadata: {
        locale: this.translocoService.getActiveLang() || 'en',
      },
    };
  }

  private sanitizeDraft(value: unknown): QuoteEnquiryDraft {
    const candidate = this.isRecord(value) ? value : {};
    const fallback = this.createDefaultDraft();

    return {
      name: this.readString(candidate['name']) ?? fallback.name,
      email: this.readString(candidate['email']) ?? fallback.email,
      company: this.readString(candidate['company']) ?? fallback.company,
      contactDetails: this.readString(candidate['contactDetails']) ?? fallback.contactDetails,
      market: this.readEnum(candidate['market'], this.markets, fallback.market),
      category: this.readEnum(candidate['category'], this.categories, fallback.category),
      volume: this.readEnum(
        candidate['volume'],
        this.volumes.map((volume) => volume.value),
        fallback.volume,
      ),
      message: this.readString(candidate['message']) ?? fallback.message,
      privacyAccepted: this.readBoolean(candidate['privacyAccepted']) ?? fallback.privacyAccepted,
    };
  }

  private getShipmentSizeLabel(volume: Volume): string {
    return VOLUME_PAYLOAD_LABELS[volume] ?? 'Shipment planning';
  }

  private createRequestId(): string {
    return globalThis.crypto?.randomUUID?.() ?? `quote_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  private nullIfEmpty(value: string): string | null {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private readJson<TValue>(key: string): TValue | null {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      return raw ? (JSON.parse(raw) as TValue) : null;
    } catch {
      return null;
    }
  }

  private writeJson(key: string, value: unknown): void {
    try {
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage errors and keep the form functional.
    }
  }

  private readString(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
  }

  private readBoolean(value: unknown): boolean | null {
    return typeof value === 'boolean' ? value : null;
  }

  private readEnum<TValue extends string>(
    value: unknown,
    allowed: readonly TValue[],
    fallback: TValue,
  ): TValue {
    return typeof value === 'string' && allowed.includes(value as TValue) ? (value as TValue) : fallback;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }
}
