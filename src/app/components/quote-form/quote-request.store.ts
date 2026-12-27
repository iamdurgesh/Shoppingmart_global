import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, TimeoutError } from 'rxjs';

import {
  QuoteEnquiryService,
  type QuoteEnquiryDraft,
  type QuoteSubmissionRecord,
} from '../../services/quote-enquiry.service';
import { QuoteRequestApiService } from '../../services/quote-request-api.service';

type QuoteSubmitStatus = 'idle' | 'submitting' | 'submitted' | 'failed';

@Injectable()
export class QuoteRequestStore {
  private readonly quoteEnquiryService = inject(QuoteEnquiryService);
  private readonly quoteRequestApiService = inject(QuoteRequestApiService);
  private readonly statusState = signal<QuoteSubmitStatus>('idle');
  private readonly errorMessageState = signal<string | null>(null);

  readonly status = this.statusState.asReadonly();
  readonly errorMessage = this.errorMessageState.asReadonly();
  readonly isSubmitting = computed(() => this.statusState() === 'submitting');

  async submitDraft(draft: QuoteEnquiryDraft): Promise<QuoteSubmissionRecord> {
    if (this.isSubmitting()) {
      throw new Error('Quote request submission already in progress.');
    }

    this.statusState.set('submitting');
    this.errorMessageState.set(null);

    let submissionKey: string | undefined;
    try {
      this.quoteEnquiryService.persistDraft(draft);
      const payload = await this.quoteEnquiryService.prepareQuoteRequestPayload(draft);
      submissionKey = payload.requestId;
      const response = await firstValueFrom(this.quoteRequestApiService.submitQuoteRequest(payload));
      const submittedPayload = {
        ...payload,
        requestId: response.requestId,
        submittedAt: response.savedAt,
        status: response.status,
      } satisfies QuoteSubmissionRecord['payload'];
      const record: QuoteSubmissionRecord = {
        payload: submittedPayload,
        savedAt: response.savedAt,
        source: 'website-quote-form',
        status: response.status,
      };

      this.quoteEnquiryService.completeSubmission(payload.requestId, draft);
      this.statusState.set('submitted');

      return record;
    } catch (error) {
      const conflict = error instanceof HttpErrorResponse && error.status === 409 && error.error?.error === 'submission_key_reused';
      if (conflict && submissionKey) this.quoteEnquiryService.forgetSubmission(submissionKey);
      this.statusState.set('failed');
      this.errorMessageState.set(error instanceof TimeoutError ? 'quote.errors.submitTimeout' :
        conflict ? 'quote.errors.submissionConflict' : 'quote.errors.submitFailed');
      throw new Error('Quote request submission failed.');
    }
  }
}
