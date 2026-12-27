import { HttpClient } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { Observable, timeout } from 'rxjs';

import { type QuoteRequestPayload } from './quote-enquiry.service';

export interface QuoteRequestResponse {
  readonly requestId: string;
  readonly savedAt: string;
  readonly status: 'queued';
}

export const QUOTE_REQUEST_TIMEOUT_MS = new InjectionToken<number>('QUOTE_REQUEST_TIMEOUT_MS', { providedIn: 'root', factory: () => 20_000 });

@Injectable({ providedIn: 'root' })
export class QuoteRequestApiService {
  private readonly http = inject(HttpClient);
  private readonly timeoutMs = inject(QUOTE_REQUEST_TIMEOUT_MS);

  readonly endpoint = '/api/quote-requests';

  submitQuoteRequest(payload: QuoteRequestPayload): Observable<QuoteRequestResponse> {
    return this.http.post<QuoteRequestResponse>(this.endpoint, payload, {
      headers: { 'Idempotency-Key': payload.requestId },
    }).pipe(timeout({ first: this.timeoutMs }));
  }
}
