import '@angular/compiler';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { signal } from '@angular/core';
import { TestBed, TestComponentRenderer } from '@angular/core/testing';
import { ServerModule, platformServer } from '@angular/platform-server';
import { TranslocoService } from '@jsverse/transloco';
import { Subject } from 'rxjs';
import { QuoteFormComponent } from '../src/app/components/quote-form/quote-form.component';
import { QuoteRequestStore } from '../src/app/components/quote-form/quote-request.store';
import { QuoteEnquiryService, type QuoteEnquiryDraft } from '../src/app/services/quote-enquiry.service';
import { QuoteRequestApiService, type QuoteRequestResponse } from '../src/app/services/quote-request-api.service';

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

beforeEach(() => {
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
    { provide: QuoteRequestApiService, useValue: { submitQuoteRequest: () => apiResponse } },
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
  apiResponse.error(new Error('private-server-detail'));
  await assert.rejects(pending, /^Error: Quote request submission failed\.$/);
  assert.equal(store.errorMessage(), 'quote.errors.submitFailed');
  assert.equal(storage.size, 1);
  assert.equal(store.isSubmitting(), false);
});
