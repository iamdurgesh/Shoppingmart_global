import '@angular/compiler';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { signal } from '@angular/core';
import { TestBed, TestComponentRenderer } from '@angular/core/testing';
import { ServerModule, platformServer } from '@angular/platform-server';
import { TranslocoService } from '@jsverse/transloco';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject, TimeoutError } from 'rxjs';
import { QuoteFormComponent } from '../src/app/components/quote-form/quote-form.component';
import { QuoteRequestStore } from '../src/app/components/quote-form/quote-request.store';
import { QuoteEnquiryService, type QuoteEnquiryDraft } from '../src/app/services/quote-enquiry.service';
import { QuoteRequestApiService, QUOTE_REQUEST_TIMEOUT_MS, type QuoteRequestResponse } from '../src/app/services/quote-request-api.service';

TestBed.initTestEnvironment(ServerModule, platformServer());

class FormUnderTest extends QuoteFormComponent {
  get form() { return this.quoteForm; }
  get submitEnabled() { return this.canSubmit(); }
  submit() { return this.submitEnquiry(); }
}

const storage = new Map<string, string>();
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
let captured: QuoteEnquiryDraft | undefined;
let submissions = 0;
const submitting = signal(false);
let apiResponse: Subject<QuoteRequestResponse>;
let apiRequested: Promise<void>;
let signalApiRequested: () => void;

beforeEach(() => {
  apiRequested = new Promise(resolve => { signalApiRequested = resolve; });
  storage.clear();
  captured = undefined;
  submissions = 0;
  submitting.set(false);
  apiResponse = new Subject<QuoteRequestResponse>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  } });
  TestBed.configureTestingModule({ providers: [
    // These tests exercise form logic without mounting a browser DOM.
    { provide: TestComponentRenderer, useValue: { removeAllRootElements() {} } },
    { provide: QuoteRequestApiService, useValue: { submitQuoteRequest: () => { signalApiRequested(); return apiResponse; } } },
    { provide: TranslocoService, useValue: {
      getActiveLang: () => 'fr',
      langChanges$: new Subject<string>(),
      events$: new Subject(),
      translate: (key: string) => key,
    } },
    { provide: QuoteRequestStore, useValue: {
      isSubmitting: submitting,
      errorMessage: signal(null),
      submitDraft: async (draft: QuoteEnquiryDraft) => {
        submissions++;
        captured = draft;
        submitting.set(true);
        const payload = TestBed.inject(QuoteEnquiryService).buildQuoteRequestPayload(draft);
        await Promise.resolve();
        submitting.set(false);
        return { payload, savedAt: payload.submittedAt, status: 'queued', source: 'website-quote-form' };
      },
    } },
  ] });
});

afterEach(() => {
  TestBed.resetTestingModule();
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

function validForm() {
  const component = TestBed.runInInjectionContext(() => new FormUnderTest());
  component.form.patchValue({
    name: 'Test Buyer', email: 'buyer@example.com',
    message: 'Please quote a pallet of textiles for our shop.', privacyAccepted: true,
  });
  return component;
}

test('immediate submit uses current fields and consent, then disables the reset form', async () => {
  const component = validForm();
  assert.equal(component.submitEnabled, true);
  component.form.patchValue({ message: 'The latest message must be submitted without waiting for autosave.' });
  await component.submit();
  assert.equal(captured?.message, 'The latest message must be submitted without waiting for autosave.');
  assert.equal(captured?.privacyAccepted, true);
  assert.equal(component.form.controls.name.value, '');
  assert.equal(component.submitEnabled, false);
  assert.equal(component.form.pristine, true);
});

test('blocks repeated submissions while a request is pending', async () => {
  const component = validForm();
  const first = component.submit();
  await component.submit();
  await first;
  assert.equal(submissions, 1);
});

test('rejects whitespace padded short names and oversized messages', () => {
  const component = validForm();
  component.form.controls.name.setValue(' a ');
  assert.equal(component.submitEnabled, false);
  component.form.controls.name.setValue('Buyer');
  component.form.controls.message.setValue('a'.repeat(4001));
  assert.equal(component.submitEnabled, false);
});

test('ignores malformed saved dates and records the selected page language', () => {
  const service = TestBed.inject(QuoteEnquiryService);
  storage.set('shoppingmart-global.quote-enquiry.draft', JSON.stringify({ draft: service.createDefaultDraft(), savedAt: 'invalid-date' }));
  assert.equal(service.loadDraftSnapshot().savedAt, null);
  assert.equal(service.buildQuoteRequestPayload(service.createDefaultDraft()).metadata.locale, 'fr');
});

test('the real store clears successful drafts and rejects concurrent requests', async () => {
  const service = TestBed.inject(QuoteEnquiryService);
  const draft = service.createDefaultDraft();
  service.persistDraft(draft);
  const store = TestBed.runInInjectionContext(() => new QuoteRequestStore());
  const pending = store.submitDraft(draft);
  await assert.rejects(store.submitDraft(draft), /already in progress/);
  await apiRequested;
  apiResponse.next({ requestId: 'SMG-TEST', savedAt: new Date().toISOString(), status: 'queued' });
  const result = await pending;
  assert.equal(result.payload.requestId, 'SMG-TEST');
  assert.equal(storage.size, 0);
  assert.equal(store.isSubmitting(), false);
});

test('the real store preserves drafts on failure without exposing server details', async () => {
  const service = TestBed.inject(QuoteEnquiryService);
  service.persistDraft(service.createDefaultDraft());
  const store = TestBed.runInInjectionContext(() => new QuoteRequestStore());
  const pending = store.submitDraft(service.createDefaultDraft());
  await apiRequested;
  apiResponse.error(new Error('private-server-detail'));
  await assert.rejects(pending, /^Error: Quote request submission failed\.$/);
  assert.equal(store.errorMessage(), 'quote.errors.submitFailed');
  assert.equal(storage.size, 2);
  assert.equal(store.isSubmitting(), false);
});

test('unchanged drafts keep their submission key across retries and service recreation', async () => {
  const service = TestBed.inject(QuoteEnquiryService);
  const draft = { ...service.createDefaultDraft(), name: 'Buyer', email: 'buyer@example.com' };
  const first = await service.prepareQuoteRequestPayload(draft);
  assert.equal((await service.prepareQuoteRequestPayload(draft)).requestId, first.requestId);
  const recreated = TestBed.runInInjectionContext(() => new QuoteEnquiryService());
  assert.equal((await recreated.prepareQuoteRequestPayload(draft)).requestId, first.requestId);
  const pending = JSON.parse(storage.get('shoppingmart-global.quote-enquiry.submission')!);
  assert.deepEqual(Object.keys(pending).sort(), ['fingerprint', 'key']);
  assert.match(pending.fingerprint, /^[a-f0-9]{64}$/);
  const changed = await recreated.prepareQuoteRequestPayload({ ...draft, message: 'A different quotation.' });
  assert.notEqual(changed.requestId, first.requestId);
});

test('storage failures retain retry identity in memory and do not break submission', async () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  const service = TestBed.inject(QuoteEnquiryService);
  const draft = service.createDefaultDraft();
  const first = await service.prepareQuoteRequestPayload(draft);
  assert.equal((await service.prepareQuoteRequestPayload(draft)).requestId, first.requestId);
  service.completeSubmission(first.requestId, draft);
  assert.notEqual((await service.prepareQuoteRequestPayload(draft)).requestId, first.requestId);
});

test('late success preserves a newer draft and its pending submission key', async () => {
  const service = TestBed.inject(QuoteEnquiryService);
  const older = { ...service.createDefaultDraft(), name: 'Older Buyer' };
  const newer = { ...older, name: 'Newer Buyer' };
  const oldPayload = await service.prepareQuoteRequestPayload(older);
  service.persistDraft(newer);
  const newPayload = await service.prepareQuoteRequestPayload(newer);
  service.completeSubmission(oldPayload.requestId, older);
  assert.deepEqual(service.loadDraftSnapshot().draft, newer);
  assert.equal((await service.prepareQuoteRequestPayload(newer)).requestId, newPayload.requestId);
});

test('timeout releases submitting state and preserves the original key for an unchanged retry', async () => {
  const service = TestBed.inject(QuoteEnquiryService);
  const draft = service.createDefaultDraft();
  const original = await service.prepareQuoteRequestPayload(draft);
  const store = TestBed.runInInjectionContext(() => new QuoteRequestStore());
  const pending = store.submitDraft(draft);
  await apiRequested;
  apiResponse.error(new TimeoutError());
  await assert.rejects(pending, /submission failed/);
  assert.equal(store.errorMessage(), 'quote.errors.submitTimeout');
  assert.equal(store.isSubmitting(), false);
  assert.deepEqual(service.loadDraftSnapshot().draft, draft);
  assert.equal((await service.prepareQuoteRequestPayload(draft)).requestId, original.requestId);
});

test('a rejected key conflict permits a fresh submission without losing the draft', async () => {
  const service = TestBed.inject(QuoteEnquiryService);
  const draft = service.createDefaultDraft();
  const original = await service.prepareQuoteRequestPayload(draft);
  const store = TestBed.runInInjectionContext(() => new QuoteRequestStore());
  const pending = store.submitDraft(draft);
  await apiRequested;
  apiResponse.error(new HttpErrorResponse({ status: 409, error: { error: 'submission_key_reused' } }));
  await assert.rejects(pending, /submission failed/);
  assert.equal(store.errorMessage(), 'quote.errors.submissionConflict');
  assert.equal(store.isSubmitting(), false);
  assert.notEqual((await service.prepareQuoteRequestPayload(draft)).requestId, original.requestId);
  assert.deepEqual(service.loadDraftSnapshot().draft, draft);
});

test('the HTTP client sends the submission key and cancels a stalled request at its deadline', async () => {
  TestBed.configureTestingModule({ providers: [
    provideHttpClient(), provideHttpClientTesting(),
    { provide: QUOTE_REQUEST_TIMEOUT_MS, useValue: 10 },
  ] });
  TestBed.overrideProvider(QuoteRequestApiService, { useFactory: () => new QuoteRequestApiService() });
  const api = TestBed.inject(QuoteRequestApiService);
  const http = TestBed.inject(HttpTestingController);
  const service = TestBed.inject(QuoteEnquiryService);
  const payload = await service.prepareQuoteRequestPayload(service.createDefaultDraft());
  const completion = new Promise(resolve => api.submitQuoteRequest(payload).subscribe({ error: resolve }));
  const request = http.expectOne('/api/quote-requests');
  assert.equal(request.request.headers.get('Idempotency-Key'), payload.requestId);
  assert.equal(request.request.method, 'POST');
  assert.ok(await completion instanceof TimeoutError);
  assert.equal(request.cancelled, true);
  http.verify();
});
