// Small topbar button that appears only when the app is not using file storage, explains why,
// and takes the access token (asked once per browser; localhost needs none).
import { h, button, icon, openPopover } from './dom.js';
import { storage, onStorageChange, setToken, getToken, reconnect } from './db.js';

const TEXT = {
  'token-required': ['Connect file storage', 'Your data is only in this browser right now. Paste the access token (DATA_TOKEN in .env) to load and save it in the app\'s files.'],
  'token-rejected': ['Token not accepted', 'The saved access token didn\'t match DATA_TOKEN in .env. Paste it again.'],
  'not-configured': ['File storage is off', 'This server has no DATA_TOKEN in .env, so it only accepts file storage requests from localhost. Your data stays in this browser.'],
  offline: ['Saving in this browser', 'File storage can\'t be reached. Changes are kept in this browser and sent when it answers again.'],
};

export function mountStorageStatus(host) {
  const slot = h('div', { class: 'storage-status' });
  host.prepend(slot);

  function openPanel(trigger, reason) {
    const [, body] = TEXT[reason];
    const input = h('input', { type: 'password', name: 'token', autocomplete: 'off', placeholder: 'Access token', 'aria-label': 'Access token', value: getToken() });
    const msg = h('p', { class: 'storage-msg', role: 'status' });
    const asksToken = reason === 'token-required' || reason === 'token-rejected';
    let close = () => {};
    const content = h('div', { class: 'storage-panel' },
      h('p', {}, body),
      storage.pending ? h('p', { class: 'meta' }, storage.pending + (storage.pending === 1 ? ' change waits' : ' changes wait') + ' to be sent.') : null,
      asksToken
        ? h('form', { class: 'row', onsubmit: async (e) => {
          e.preventDefault();
          setToken(input.value.trim());
          msg.textContent = 'Connecting…';
          await reconnect();
          if (storage.mode === 'file') { close(false); location.reload(); } else msg.textContent = TEXT[storage.reason] ? TEXT[storage.reason][1] : 'Still not connected.';
        } }, input, h('button', { type: 'submit', class: 'btn primary small' }, 'Connect'))
        : button('Try again', async () => {
          msg.textContent = 'Connecting…';
          await reconnect();
          if (storage.mode === 'file') { close(false); location.reload(); } else msg.textContent = 'Still not reachable.';
        }, 'btn small', 'refresh'),
      msg);
    close = openPopover(trigger, content, { label: 'File storage', className: 'storage-popover' });
    if (asksToken) input.focus();
  }

  function draw() {
    slot.replaceChildren();
    const reason = storage.mode === 'local' ? storage.reason : null;
    if (!reason || !TEXT[reason]) return;
    const btn = h('button', { type: 'button', class: 'btn small storage-btn', dataset: { reason }, 'aria-haspopup': 'dialog', onclick: () => openPanel(btn, reason) },
      icon(reason === 'offline' ? 'alert' : 'info'), TEXT[reason][0]);
    slot.append(btn);
  }
  onStorageChange(draw);
  draw();
}
