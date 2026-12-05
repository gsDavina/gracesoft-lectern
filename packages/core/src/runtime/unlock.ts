import { decryptJson, DecryptError, type EncryptedPayload } from '../crypto.js';
import { h } from './render.js';

/**
 * Accessible unlock screen for passphrase-protected decks. Decryption is async (WebCrypto),
 * so repeated wrong attempts never block the page.
 */
export function showUnlock<T>(root: HTMLElement, payload: EncryptedPayload): Promise<T> {
  const doc = root.ownerDocument;
  return new Promise<T>((resolve) => {
    const input = h(doc, 'input', {
      id: 'gs-passphrase',
      type: 'password',
      name: 'passphrase',
      autocomplete: 'current-password',
      required: '',
      'aria-describedby': 'gs-unlock-error',
    });
    const button = h(doc, 'button', { type: 'submit' }, ['Unlock']);
    const error = h(doc, 'p', {
      id: 'gs-unlock-error',
      class: 'gs-unlock-error',
      role: 'alert',
      'aria-live': 'assertive',
    });
    const form = h(doc, 'form', { class: 'gs-unlock', 'aria-labelledby': 'gs-unlock-title' }, [
      h(doc, 'h1', { id: 'gs-unlock-title' }, ['This deck is protected']),
      h(doc, 'label', { for: 'gs-passphrase' }, ['Passphrase']),
      input,
      button,
      error,
    ]);
    let attempts = 0;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      button.textContent = 'Unlocking…';
      error.textContent = '';
      decryptJson<T>(payload, input.value)
        .then((value) => {
          form.remove();
          resolve(value);
        })
        .catch((err: unknown) => {
          attempts++;
          error.textContent =
            err instanceof DecryptError
              ? `${err.message} Please try again.${attempts > 2 ? ` (${attempts} attempts)` : ''}`
              : 'Could not unlock this deck.';
          input.value = '';
          input.setAttribute('aria-invalid', 'true');
          input.focus();
        })
        .finally(() => {
          button.disabled = false;
          button.textContent = 'Unlock';
        });
    });
    root.replaceChildren(form);
    input.focus();
  });
}
